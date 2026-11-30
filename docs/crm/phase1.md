# Minha Gestão — Fase 1 (proposta para homologação)

Base: main após #122, #123 e #124 (`8ddd4fe46f1cae2600a96d014ec63f471240ead0`). Referência: `docs/qa/pre-crm-audit-20261130.md`.

## Escopo entregue

- Conta → Meu negócio → Minha Gestão, visível somente quando a RPC de negócios CRM confirma owner/admin. Seletor para empresas e autônomos, inclusive administradores operacionais que não são owners do portal público.
- Dashboard com contagens reais: clientes ativos, orçamentos em rascunho/enviados, serviços planejados/em andamento e orçamentos aprovados. Sem indicadores financeiros ou de agenda fictícios.
- Clientes: nome obrigatório; telefone, WhatsApp, e-mail, endereço e notas opcionais; pesquisar nome/contato, editar, arquivar/restaurar e consultar histórico por cliente. Até 50 orçamentos/50 serviços recentes no histórico, com listagem paginada geral em Serviços.
- Orçamentos: cliente ativo, título/descrição, 1–50 itens, quantidade com até três casas decimais, centavos e total calculado novamente no banco. Referência opcional ao catálogo próprio. Sob orçamento não gera zero fictício; valor zero somente quando informado explicitamente. Itens preservam descrição/preço privados.
- Status manuais: rascunho → enviado/cancelado; enviado → aprovado/recusado/cancelado; aprovado pode ser cancelado apenas antes de gerar serviço. “Enviado” registra uma ação externa; não envia mensagem, e-mail, documento ou cobrança. Conteúdo deixa de ser editável após envio, preservando seu histórico.
- Um orçamento aprovado gera uma única ordem de serviço com snapshot do título, descrição e valor. Planejado → em andamento/cancelado; em andamento → concluído/cancelado. Estados finais não são reabertos nesta fase.
- Agenda e Financeiro identificados como próximas fases, sem botões operacionais, gravações ou números inventados. A navegação principal continua com quatro abas. Home/admin não redesenhados.

## Rotas e integração

Rotas novas e autenticadas: `/conta/gestao` e `/conta/gestao/:businessId/:section?`; seções `clientes` e `servicos`, resumo por padrão. IDs de URL não autorizam acesso: RPCs verificam o ator e o tenant. Links para módulos futuros mostram indisponibilidade, sem operações.

`CrmProvider` injeta o adapter padrão Supabase ou um repositório sintético exclusivo de testes. Conta inclui `CrmEntry` independentemente da lista owner-only do perfil profissional, permitindo o papel admin exigido. Página e workspace reiniciam por usuário/negócio; respostas atrasadas são descartadas. Não há cache de dados comerciais em localStorage no app real, importação de contatos/mensagens ou alteração dos serviços públicos.

Se as RPCs ainda não existem, o card não é mostrado e a rota direta informa preparação. Não há fallback de dados simulados no app real. A migration não foi aplicada; a funcionalidade com dados reais depende de revisão/autorização futura.

## Modelo de dados proposto

| Estrutura privada | Finalidade e integridade |
| --- | --- |
| `crm_clients` | Cliente sem conta Supabase; business_id obrigatório; contatos opcionais; archived_at; versão; datas de criação/atualização |
| `crm_estimates` | Cliente do mesmo tenant por FK composta; status; total em centavos; versão otimista |
| `crm_estimate_items` | FK composta ao orçamento e às referências opcionais `business_offers`/`services`; descrição, quantidade, preço e subtotal histórico; posição única |
| `crm_orders` | FKs compostas a cliente e orçamento; unicidade negócio/orçamento; snapshot e estado operacional |
| `crm_operations` | Recibos privados por negócio/request_id, ator, hash do comando e identidade do resultado. Não copia o conteúdo de contatos/notas |
| `crm_audit` | Ator, tenant, entidade, comando, versão e data; sem texto dos campos comerciais |

As únicas mudanças fora do schema privado são três wrappers RPC autenticados e a constraint única aditiva `(id,business_id)` em `public.business_offers`, necessária à FK composta. O ID já é PK; não altera/duplica registros, preços, publicação ou permissão do catálogo. Referência a oferta/serviço apagado definitivamente torna somente a referência nula e mantém o snapshot; ofertas excluídas logicamente continuam independentes do orçamento.

## Autorização e isolamento

- Fonte de autoridade: `business_members`, com owner/admin. Viewer, usuário sem vínculo e funcionário de `business_team_members` não ganham acesso.
- O helper atual `can_manage_business` do marketplace tornou-se owner-only em uma migration anterior. A Fase 1 **não o altera**: usa helper CRM próprio para owner/admin, preservando as mesmas restrições de conta, moderação, exclusão do negócio e uma sessão Auth real ainda válida.
- Contas restritas, negócios suspensos/excluídos e sessões revogadas são bloqueados para leitura e escrita; não existe política especial de leitura histórica para suspensos nesta fase.
- Todas as tabelas CRM têm RLS. As quatro tabelas comerciais possuem policy por tenant para defesa adicional; nenhum acesso direto é concedido a anon/authenticated. Operações e auditoria são exclusivamente privadas. Wrappers SECURITY INVOKER chamam funções privadas de escopo fixo, SECURITY DEFINER com search_path vazio e checagem do ator. Nenhuma API anônima de clientes/orçamentos.
- Trigger impede trocar ID ou business_id, mesmo que um gestor tenha acesso aos dois negócios. FKs compostas rejeitam referências cruzadas. Não se atribui dono aos três rascunhos órfãos nem se altera qualquer registro legado.
- Escritas serializadas por lock do negócio, autorização reconferida após o lock, versão otimista e UUID de operação obrigatório. Retry idêntico retorna a entidade existente sem duplicar auditoria. Reuso com outro payload/ator é rejeitado. Dois pedidos de geração de serviço retornam a mesma ordem do orçamento aprovado.
- Limites técnicos: 10.000 clientes/negócio, 50 itens/orçamento, quantidade 0–10.000 com até três casas (zero não permitido), preço unitário até 100.000.000 centavos e total até 100.000.000.000 centavos; payload até 64 KiB; páginas de 20. A UI valida e o banco impõe os limites.
- Rede/timeout não declara sucesso. A mesma tentativa conserva request_id; um novo cliente conserva o ID mesmo após resultado incerto. Alterar dados depois de uma confirmação perdida pode exigir reabrir o registro, em vez de sobrescrever silenciosamente outra versão.

## Retenção, arquivamento e exclusão (política para revisão antes de Production)

Somente nome é exigido; contatos/notas não são importados e devem ser limitados à finalidade do atendimento. Dados permanecem privados e separados do perfil público. Notas não são local apropriado para dados sensíveis desnecessários.

Arquivar remove o cliente das novas seleções, preservando o vínculo com orçamentos/serviços anteriores; restaurar exige acesso atual e versão correta. Arquivamento não é eliminação nem anonimização. Não há DELETE público/automático nesta fase, evitando apagar histórico comercial por engano.

Política operacional proposta: revisar clientes arquivados a cada 90 dias; conservar dados ativos somente durante a finalidade documentada do negócio; retenção de evidências comerciais depende da necessidade e obrigações aplicáveis, não de um prazo universal inventado. Recibos de idempotência podem ser revisados após 30 dias e auditoria técnica após 12 meses, com aprovação do responsável e sem cópias de contatos/notas. Não há job de expurgo implantado nesta entrega. Esses intervalos são propostas de produto para revisão, não prazos legais declarados.

Pedidos de acesso/correção/eliminação devem ser verificados pelo responsável: identificar registros por negócio, analisar vínculos e obrigações de conservação, registrar a decisão sem copiar os dados para logs e executar exclusão ou anonimização em procedimento controlado/auditado. FKs restritivas impedem apagar um cliente ligado a documentos sem antes revisar o histórico. Não se promete eliminação integral usando só archived_at. O procedimento de expurgo/anonimização e os prazos aprovados devem ser validados antes de uso em Production; não se fará exclusão automática nesta homologação.

Referência: [LGPD, texto compilado, especialmente arts. 15, 16 e 18](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm). A revisão da finalidade e das hipóteses de conservação integra a preparação para implantação.

## Migração e preflight

Arquivo: `supabase/migrations/20261130161722_mini_crm_phase1.sql`, criado com `supabase migration new mini_crm_phase1` (CLI 3.4.0).

Requer Auth sessions/JWT, businesses/business_members, restrições/moderação, catálogo de ofertas/serviços e pgcrypto já existentes. Não depende de habilitar Asaas nem modifica Push, contratos ou gatilhos de cobrança.

Preflight obrigatório antes de implantação: confirmar projeto `yazdjiwaksamizrbqewq`, hash revisado, 38 migrations anteriores aplicadas, ausência dos objetos novos e de colisão da constraint, SQL/RLS local, lock_timeout, dry-run exclusivo. Executado `supabase db push --dry-run --skip-vault --remote=yazdjiwaksamizrbqewq`; a saída deve listar apenas este arquivo, sem seeds/roles. **SQL remoto não autorizado e não aplicado.** Hash final e evidências no PR/arquivo `phase1-validation.md`.

Aplicação futura precisa de autorização específica. A sequência é revisar/aplicar esta migration, read-back e testes autenticados consentidos, validar o fluxo real em Preview, só depois revisar merge. Não transformar Preview sintético em prova de gravação remota.

## Homologação e próximos passos

- QA em `/qa/minha-gestao/` somente nos builds Preview; credenciais Supabase removidas desse bundle. Dados sintéticos no navegador, rotulados; nunca grava no banco. Recarregar conserva apenas a demonstração e o botão de reinício remove somente a chave sintética.
- Testes de componentes usam o mesmo repositório sintético; evidência de RLS/FKs/idempotência vem do PostgreSQL isolado, não desse mock.
- Capturas Chromium locais e métricas 320/360/375/393/430/768/1024/1440/1920 em `docs/screenshots/minha-gestao-phase1/`. Emulação não comprova funcionamento físico no Safari/PWA do iPhone.
- Fase 2 adicionará agenda ao tenant existente e fuso próprio. Fase 3 será escrituração manual privada; não usará Asaas/assinatura ou habilitará pagamentos automaticamente.
- Pendentes antes de Production: revisão da migration/política de retenção, autorização de aplicação, homologação real com dados consentidos e iPhone instalado. PR permanece em rascunho e sem merge.
