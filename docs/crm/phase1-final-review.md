# PR #125 — revisão final e roteiro de homologação real

Data: 30/11/2026 (America/Campo_Grande). Branch `feat/minha-gestao-phase1`. Base/main `8ddd4fe46f1cae2600a96d014ec63f471240ead0`; implementação revisada `55d790b46da082643affe963acc659dc12af9dea`. SHA da revisão e CI final registrados no PR.

## Parecer técnico

A migração está pronta para solicitar autorização específica de aplicação. Não aplicada nesta rodada; nenhum cliente/orçamento/serviço remoto criado. O PR permanece em rascunho, sem merge. O uso real e o aceite físico continuam pendentes. Não houve defeito comprovado que exigisse alterar o SQL ou recriar funcionalidades.

Arquivo: `supabase/migrations/20261130161722_mini_crm_phase1.sql`.

SHA-256 conferido, sem alteração:

```text
da7dcb0c220edaf0ca729028b6eeb09b2efab836d70cfd8fc19daa8dbeb7a869
```

## Revisão integral

- Seis tabelas privadas: clientes, orçamentos, itens, ordens, recibos de idempotência e auditoria. `business_id` obrigatório; chaves compostas rejeitam cliente, orçamento e catálogo de outro negócio. Trigger impede trocar identidade/tenant mesmo com permissão nos dois negócios.
- Owner/admin de `business_members`, sessão Auth válida e conta/negócio sem bloqueio são exigidos. Viewer, visitante, terceiro e administrador da plataforma sem vínculo operacional não têm acesso. A equipe pública não tem vínculo de login e não cria `business_members`; nem o ator que registra o consentimento recebe acesso por isso.
- Todas as seis tabelas com RLS e sem grants diretos para anon/authenticated. Wrappers no schema public são SECURITY INVOKER e executáveis somente por authenticated; schema público não significa leitura anônima. Helpers definer têm search_path vazio e verificam autorização; `crm_result` não é executável por usuários. Não há ramo de acesso geral para plataforma/admin.
- Contatos privados nunca são projetados no perfil público; nenhuma importação de contatos/conversas. Usuários operacionais do banco possuem os privilégios próprios de infraestrutura, sujeitos ao controle de acesso do projeto; a aplicação não cria um acesso administrativo geral ao conteúdo comercial.
- Valores em centavos e itens com quantidade controlada; subtotal/total recalculados no servidor. Descrição/preço históricos independentes do catálogo; remoção da referência mantém o snapshot. Orçamento enviado fica imutável e uma aprovação gera no máximo uma ordem.
- Comandos serializados por negócio, versão otimista e nonce vinculados ao ator/payload; retry não duplica entidade/auditoria. Corrida de edições obsoletas não sobrescreve a vencedora. Operações/auditoria não copiam contatos e observações.
- Arquivamento preserva histórico. Não há DELETE/expurgo automático, cobrança automática, mudança de publicação, alteração de dados legados, concessão de owner nem alteração financeira.

## Impacto da chave em business_offers

`UNIQUE(id,business_id)` é necessária à referência composta, pois o PostgreSQL precisa de chave única exatamente nas colunas referenciadas. ID já é PK: não pode criar conflito de duplicidade com os dados atuais. Serviços já possuem essa chave. O catálogo remoto tem uma oferta e ocupa 49.152 bytes incluindo índices; nenhuma colisão de nome ou constraint inválida nas dependências.

Custo: índice adicional, manutenção nas escritas e lock de DDL durante a criação. `lock_timeout=5s` limita espera por lock; não limita todo o tempo de execução. Transação reverte se não conseguir concluir. Executar em período tranquilo e reconferir volume/locks no momento da aplicação; em crescimento significativo, reavaliar procedimento antes de autorizar. Não alterar/remover índices antigos ou editar ofertas. Se a migração falhar, interromper e analisar, sem reparar histórico ou reaplicar parcialmente. Após aplicação com dados reais, não usar rollback destrutivo; corrigir por migração revisada.

## Preflight somente de leitura

- Projeto `yazdjiwaksamizrbqewq`, nome `pereiraoapp`, ACTIVE_HEALTHY, PostgreSQL 17.
- Histórico remoto: 38 versões, CRM ausente. Nenhum objeto ou função crm_* remoto; nenhuma colisão `crm_offer_tenant_key`.
- Dependências conferidas: businesses, business_members, services, business_offers, business_moderation, account_restrictions; auth.sessions id/user_id/not_after; pgcrypto digest; authenticated possui USAGE em private. `account_enabled` preservado.
- Quatro negócios, dois usuários, uma oferta; três rascunhos sem vínculo não são regularizados automaticamente. Há um autônomo publicado com owner de conta confirmada/não restrita, elegível para homologação consentida.
- `phase=initial_free`, new_contracts_enabled=false, contracting_ready=false. Zero vínculos de assinatura Production, pagamentos Production, solicitações/eventos avulsos Production e janelas abertas.
- CLI 3.4.0 e opções verificadas. Executado somente `db push --dry-run --skip-vault --remote=yazdjiwaksamizrbqewq`:

```text
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261130161722_mini_crm_phase1.sql
{"upToDate":false,"dryRun":true,"migrations":["20261130161722_mini_crm_phase1.sql"],"seeds":[],"roles":[],"message":"Finished supabase db push.","target":{"kind":"linked","project_ref":"yazdjiwaksamizrbqewq","project_name":"pereiraoapp","environment":"production"}}
```

Nenhum reparo de histórico, SQL de implantação, Secret, flag financeira, webhook, Asaas ou configuração Production executado/alterado.

## Política mínima de dados revisada

Mantida a política de `phase1.md`: nome obrigatório, contatos opcionais, minimização de notas e finalidade do atendimento. Arquivados continuam no histórico; não há exclusão automática de documentos/valores. Revisão proposta de arquivados a cada 90 dias; recibos após 30 dias e auditoria após 12 meses são pontos de revisão humana, não jobs nem prazos legais obrigatórios. Revisão não significa expurgo automático de recibos que ainda protegem retries.

Procedimento de eliminação: responsável verifica identidade e autoridade sobre o negócio; localiza somente registros daquele tenant; avalia vínculos, finalidade/obrigações de conservação; registra decisão sem copiar contatos para logs; prepara operação específica revisável e auditada de eliminação/anonimização, preservando integridade e conservação exigível. Cliente com documentos não é apagado por simples arquivamento. Decisões e prazos definitivos precisam de aprovação antes de uso operacional Production; não se promete conformidade integral apenas com essas medidas. Não implementado expurgo nesta fase.

## Testes desta revisão

Adicionadas nove asserções ao SQL local sem modificar a migração: administrador de plataforma/viewer, ator de consentimento da equipe, negação de escrita sem vínculo, seis tabelas com RLS, contrato dos wrappers, helper sem leitura irrestrita, search_path e recibos/auditoria privados. Total: 50 asserções CRM e dois ensaios concorrentes em conexões reais locais. A suíte completa inclui os testes anteriores de transferência por gestor de dois negócios, arquivo/histórico, FKs, valores e isolamento.

Resultado da suíte unitária/integração, typecheck, build, SQL/RLS, histórico e CI: registrado no corpo atualizado do PR após concluir as execuções. Nenhum teste usa dados pessoais reais. As 63 verificações visuais da entrega original continuam válidas: não houve alteração de UI nesta revisão. A ideia de identificação “CRM Pereirão” fica registrada como sugestão editorial, preservando Minha Gestão e seu subtítulo, sem redesenhar nesta revisão do banco.

## Roteiro pós-autorização — ainda NÃO executado

1. Reconfirmar hash, projeto, main, histórico, locks e dry-run exclusivo; aplicar somente o arquivo autorizado; read-back de seis tabelas, constraints, funções, grants, RLS e histórico. Não fazer merge.
2. Abrir o Preview normal do PR, fora de `/qa/minha-gestao/` (essa rota continua sintética). Entrar pessoalmente com owner legítimo. Não copiar token/senha ao chat. Conta → Minha Gestão → selecionar o negócio já autorizado.
3. Usar nome sintético “Cliente de homologação CRM” com consentimento do responsável e sem telefone, e-mail ou endereço pessoal. Registrar IDs internamente e nome do negócio, sem expor contatos. Salvar, recarregar, sair/entrar e confirmar o mesmo registro/versão.
4. Editar a observação para “Homologação consentida, sem cobrança”. Confirmar versão incrementada e ausência de cliente duplicado.
5. Criar orçamento “Homologação CRM — R$ 150,00”, itens “Serviço de teste” 2 × R$ 50,00 e “Material de teste” 1 × R$ 50,00. Total 15.000 centavos. Sem checkout, transação bancária ou Asaas. Salvar/reabrir e conferir itens/total.
6. Marcar enviado manualmente, depois aprovado. Gerar uma ordem, registrar IDs e confirmar unicidade; reabrir/retry consentido da mesma operação não gera outra ordem. Atualizar planejado → em andamento → concluído, verificando persistência.
7. Arquivar o cliente e recarregar. Ele some da seleção ativa, mas permanece em arquivados com orçamento e ordem no histórico. Não excluir documentos de teste sem procedimento posterior autorizado.
8. Em outra conta legítima autorizada para testar, tentar consultar o negócio/IDs da primeira: acesso negado, sem mostrar contatos. Conferir resposta segura após troca de conta, sem conteúdo anterior. Uma segunda área operacional positiva só será testada se houver outro negócio legítimo autorizado; não usar os três rascunhos sem owner nem inventar titularidade. O teste de gestor de dois negócios/manipulação de IDs já existe no SQL isolado.
9. Conferir auditoria, recibos, versões, total e um único serviço por orçamento por consultas restritas aos IDs do ensaio. Confirmar números financeiros Production e initial_free inalterados. Teste físico Safari/PWA e aceite antes de revisar merge.

Critério de parada: erro de autorização, duplicidade, divergência de total/histórico, exposição de outro tenant ou incompatibilidade banco/frontend. Preservar registros/auditoria; não contornar RLS nem editar estado direto no banco.
