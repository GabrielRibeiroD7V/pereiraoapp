# Auditoria funcional antes de Minha Gestão — 30/11/2026

## Conclusão e limites

A base permite iniciar o desenho/implementação do Mini CRM, sem recriar cadastro, autenticação ou mensagens. Foram encontrados e corrigidos dois defeitos de cliente: retenção de estado privado na troca de conta e paginação de histórico de mensagens. O CRM não foi implementado: não há novas tabelas, rotas, abas ou operações financeiras nesta entrega.

A aprovação é técnica, apoiada em código, integração simulada, PostgreSQL isolado, consultas remotas somente de leitura e CI. Não equivale a homologação física completa de todos os aparelhos. O responsável confirmou recebimento Push no iPhone; essa evidência é declarada pelo participante, não foi repetida nem substituída por HTTP 200. Clique, logout offline/troca de contas e Android permanecem com testes físicos pendentes.

## Estado auditado

- Repositório `GabrielRibeiroD7V/pereiraoapp`; Supabase `yazdjiwaksamizrbqewq`, ACTIVE_HEALTHY, PostgreSQL 17.
- Main inicial: `fa6cf3300ad5ca9550d58cd687b8308f73da0759`; produção Vercel READY nesse commit no início.
- #112 integrado em `bd4165a320197f7223a2b1a04af2745d94dcf787`.
- #87 integrado em `f343e2fe6c739473940b0e415ff520050528d5c7`.
- #111 integrado em `78cda8dc39b940a22de2b55619a22377220c59a3`.
- #120 integrado em `50e119e5fbbd4c41d2d58fb980297564ad07743b`.
- #121 integrado em `fa6cf3300ad5ca9550d58cd687b8308f73da0759`.
- Correção de isolamento: [PR #122](https://github.com/GabrielRibeiroD7V/pereiraoapp/pull/122), fonte `a6d5926d9448f71d944d9d0381dc30232832bd60`, merge `d68dbb8bae246b4af94670e8dff13edc6e6af074`; CI aprovado antes e depois do merge.
- Correção de paginação e este relatório: branch `fix/message-history-pagination`, PR próprio. SHA final/deploy registrados na entrega e no PR após integração.

### Compatibilidade de banco

CLI Supabase 3.4.0 e opções verificadas antes do preflight. Comando executado:

```sh
supabase db push --dry-run --skip-vault --remote=yazdjiwaksamizrbqewq
```

Resultado: `upToDate: true`, `dryRun: true`, `migrations: []`, `seeds: []`, `roles: []`; projeto correto, ambiente production. Histórico remoto com 38 migrações, incluindo horários, ofertas, equipe/localização, avulsos e as duas migrations Push. Nenhuma migration foi editada, reaplicada, reparada ou executada. As 43 RPCs com nomes literais identificadas no frontend existem no catálogo remoto; verificações de tabelas/colunas, grants e constraints complementam essa comparação. Existência de RPC não comprova por si só todos os ramos de execução; os contratos são exercitados pelos testes SQL/RLS e de integração.

## Matriz funcional e evidências

| Área | Verificação técnica | Limite da evidência |
| --- | --- | --- |
| Cadastro/edição | Empresas e autônomos, categorias principal/adicionais, regiões, validação, retomada de rascunho, gravação e reabertura: suítes professional, registration_matrix e marketplace | Não foram criados negócios ou alterados perfis reais para testar |
| Foto principal/bio | Ponteiro próprio do retrato, paths legados, confirmação de mídia, troca e persistência, isolamento no Storage; testes profile_images/profile_storage/work/editor | Consulta remota: zero ponteiros de retrato sem mídia ready e zero objetos ausentes entre fotos ready de retrato/portfólio |
| Serviços/produtos | Ofertas ativas, edição/exclusão/ocultação, sob orçamento sem zero fictício, destaque limitado, busca unificada por nome/cidade e vínculo com publicações; testes offers_unified_search | Há uma oferta no banco; não foi publicada, editada ou duplicada nesta rodada |
| Publicações/portfólio | Autoria, legendas, fotos diretas/legadas, paginação e moderação; testes work_posts, personal_posts e post_direct_photos | Nenhuma publicação real criada |
| Horários | Opcional, dois intervalos, almoço, meia-noite, 24h, semana/fusos MS e PR, concorrência, persistência e prévia; testes hours e business_working_hours | Tabela remota existe, mas ainda sem horários gravados; persistência exercitada em fixtures/SQL local |
| Equipe/endereço | Limite 10, consentimento, ordenação, contatos individuais, endereço público confirmado, URL oficial de mapas; testes business_team_location e Presence | Zero integrantes e endereços gravados atualmente; nenhum funcionário foi criado para homologar |
| Mensagens | Texto, última mensagem, não lidas, marcação ao abrir em primeiro plano, realtime privado por usuário, reconsulta ao retorno, polling de segurança, UUID idempotente por envio; testes messages/account_conversations/internal_messages/notifications | Sem novo envio a pessoas reais. Não há indicador de digitação implementado; não foi criado nesta auditoria |
| Push | Edge message-push ACTIVE v41, protocolo 2 no worker oficial, vínculo por sessão/dispositivo e payload genérico sem texto/nome privado; testes Push/logout/worker/RLS | iPhone recebido segundo confirmação do responsável. Aceitação pelo provedor não é evidência automática de exibição/clique |
| Conta/admin | Acesso administrativo verificado no backend, usuário comum/anon negados, ações auditadas e conflito otimista; testes admin e owner_publication | Não se executou moderação ou alteração operacional real |
| Categorias/Home | 16 categorias ativas no Supabase; catálogo compartilhado; ilustrações, centralização, banners e rotas existentes preservados | Sem alteração de CSS ou identidade visual |
| PWA | Manifesto, ícones oficiais, standalone/scope/start_url, protocolo 2, atualização consentida, versão HTML/SW/JSON coerente; suítes pwa/worker | Sem limpar cache, forçar worker, remover PWA ou interferir em formulários reais |
| Responsividade | Revisão do CSS existente: barra inferior, safe-area, banner limitado à largura, chat móvel, tamanhos de toque; regressões DOM/fixtures e registros anteriores em docs/screenshots | Não foi feita nova captura nem inspeção física de todas as larguras. iPhone/Android/desktop real continuam na matriz de reteste abaixo |

Smoke HTTP do site oficial: `/`, `/buscar`, `/conta`, `/mensagens`, `/admin`, manifesto, worker e versão retornaram 200. Nas rotas privadas, isso confirma apenas a entrega do shell SPA, não acesso autenticado a dados. As autorizações são verificadas por RLS/RPC e testes próprios.

## Defeitos comprovados e correções

### 1. Estado da conta anterior — prioritário antes do CRM

Causa: Conta e rotas privadas podiam conservar componentes e negócios da identidade anterior enquanto a nova consulta aguardava. Impacto: referências/links privados antigos exibidos e central profissional redirecionando ao negócio anterior. Não foi demonstrado bypass da RLS. Correção: reiniciar o conteúdo pelo ID do usuário; token refresh da mesma conta preserva formulários. Dois testes falharam antes e quatro regressões passaram depois. Ver `docs/qa/account-session-isolation.md` e PR #122.

### 2. Histórico descartado/duplicado — importante, corrigido

Causa: refresh do chat substituía tudo pela última página; carregar anteriores concatenava resultados sem deduplicação e o scroll dependia do tamanho total. Impacto: histórico carregado desaparecia no polling, respostas simultâneas podiam duplicar itens e carregar anteriores levava ao fim da conversa.

Correção em `MessagesPages.tsx`: cache somente de páginas confirmadas, merge por ID com ordenação, cursor mais antigo preservado, resposta antiga descartada quando seu cursor foi substituído, exclusão de IDs otimistas da reconciliação e scroll pelo último ID. Se o lote mais recente for totalmente desconectado do histórico conhecido após ausência longa, a janela/cursor são reiniciados para permitir carregar o intervalo faltante, sem apresentar histórico descontínuo como completo. Nenhuma mudança na RPC, envio, auditoria ou banco.

Quatro regressões cobrem refresh após paginação, corrida entre lote antigo/novo sem duplicação, erro/retry/duplo clique e resposta antiga de janela desconectada. Três falharam antes da correção. Resposta em edição permanece intacta.

## Segurança, integridade e pendências

### Bloqueantes técnicos encontrados

O isolamento de estado entre contas precisava de correção antes de reutilizar o portal no CRM. Foi corrigido e validado no PR #122. Nenhum bloqueante de autorização no banco foi comprovado pelos testes executados; isso não substitui testes físicos pendentes nem é garantia de ausência de vulnerabilidades.

### Importantes, sem alteração automática

1. **Três rascunhos antigos sem responsável:** dos quatro negócios existentes, três (criados em 20/11, dois perfis autônomos e uma empresa) não possuem `business_members`. Todos estão draft; zero negócios sem membros fora de draft. Não presumir que sejam testes, não publicar, apagar ou inventar proprietário. O cadastro atual cria negócio+owner atomicamente. Antes de disponibilizar CRM a esses três registros, o responsável precisa comprovar titularidade/destino e autorizar reconciliação específica. O negócio com proprietário válido não depende dessa reconciliação.
2. **Push legado:** cinco inscrições preservadas na consulta atual, três sem sessão/binding legado; uma Apple do protocolo 2 com sessão válida. As legadas não provam logout por sessão nem origem atual do aparelho. Reativação consentida de cada dispositivo deve concluir a transição, preservando os demais. Não houve exclusão em massa. A Edge atual usa conteúdo genérico inclusive para destinos legados; entrega após logout em clientes antigos ainda exige homologação específica.
3. **Senhas vazadas:** Advisor confirma recurso desabilitado. Organização Supabase no plano Free; [documentação oficial](https://supabase.com/docs/guides/auth/password-security) limita a proteção HaveIBeenPwned a Pro ou superior. Não se alterou plano, configuração Auth nem senhas. Avaliar upgrade separadamente, sem relacionar essa decisão à gratuidade comercial do Pereirão.
4. **Teste físico de isolamento/clique:** não tratar o recebimento confirmado no iPhone como prova de clique correto, logout offline, troca de contas, outro dispositivo ou Android. São critérios de homologação específicos, listados abaixo.

### Advisor: classificação sem remoções indiscriminadas

- 47 INFO de RLS sem policies: 46 tabelas privadas e `public.post_offer_links`. O banco não concede acesso direto a anon/authenticated nas privadas; `post_offer_links` também revoga acesso direto e usa RPCs autorizadas. Ausência de policy é bloqueio padrão, não vazamento demonstrado.
- 11 WARN de SECURITY DEFINER acessíveis a anon: leitura pública filtrada e RPCs server-to-server autenticadas por assinatura. 43 WARN para authenticated: comandos autorizados por ator, negócio, sessão ou administração. Os testes SQL/RLS exercitam negação, isolamento, assinatura, replay e escopo; não se revogaram permissões legítimas para silenciar o Advisor.
- Zero funções definer de public/private sem `search_path` restrito; zero tabelas públicas sem RLS; zero constraints não validadas; zero grants diretos às tabelas privadas para anon/authenticated na consulta remota.
- Desempenho: 32 INFO de FKs sem índice de cobertura, 2 WARN de auth RLS initplan, 16 WARN de policies permissivas múltiplas, 19 INFO de índices sem uso e 1 INFO sem PK (`post_offer_links`, com unicidade por origem). Com quatro negócios e sem plano lento comprovado, não foi criada migration de índices nem removido índice/policy. Medir EXPLAIN/volume antes de otimizar; não copiar padrões ineficientes para as tabelas do CRM.

### Financeiro preservado

Estado remoto: `phase=initial_free`, novas contratações false, contracting_ready false, zero assinaturas reais, zero pagamentos Production, zero solicitações avulsas Production e zero janelas avulsas abertas. Não há vencimento automático por três meses. Não houve operação Asaas, ativação de receiver/webhook, modificação de HMAC/Secrets/flags, cobrança, contrato ou nova migration. O financeiro simples do CRM proposto abaixo é escrituração, não integração de cobrança.

## Validação executada

- Base antes de correções: 1.222 testes/100 arquivos aprovados.
- PR #122: 1.226 testes/102 arquivos, typecheck, build e CI/SQL-RLS aprovados.
- Com as duas correções: 1.230 testes/103 arquivos aprovados; typecheck e build verificados antes do PR de paginação.
- SQL/RLS: suítes completas no PostgreSQL 17 isolado; nenhum dado de teste inserido no projeto remoto. Preflight remoto apenas dry-run.
- Lint: o projeto não disponibiliza script próprio; executados TypeScript, testes, build e `git diff --check`.
- Build mantém avisos preexistentes de imports dinâmicos também estáticos. Uma primeira execução local encontrou ENOTEMPTY no diretório gerado dist; execução sequencial posterior aprovada. Não se alterou código por esse erro de artefato local.
- CI e Vercel do PR final são condição de integração; resultados e SHA final constam na entrega/PR.

## Reteste físico restante, sem repetir Push já confirmado

1. **iPhone oficial:** após atualizar sem apagar dados, tocar em uma notificação recebida e confirmar a conversa/conta correta e ausência de texto privado no bloqueio. Não enviar nova mensagem apenas para repetir recebimento já confirmado.
2. **Duas contas consentidas:** validar logout online e offline, entrar B no mesmo aparelho e não exibir aviso/conteúdo de A; preservar outro aparelho de A. Não excluir ou testar inscrições de terceiros.
3. **Android e desktop:** instalação quando suportada, teclado/safe-area/barra, foco e retorno do segundo plano, versão instalada e permissões Push. Não há aparelho Android físico controlado nesta auditoria.
4. **Chat:** carregar anteriores e aguardar atualização, mantendo posição e rascunho; confirmar nenhuma duplicação visual após retorno/reconexão.
5. **Cadastro/horários/equipe:** no próximo teste consentido de um negócio legítimo, salvar/reabrir e verificar a prévia no aparelho. Nenhum cadastro real foi modificado para marcar esse cenário como aprovado.

## Preparação do Mini CRM — proposta, sem implementação

### Entrada e identidade

Adicionar futuramente **Conta → Minha Gestão**, dentro das quatro abas atuais. Resolver o negócio a partir dos negócios gerenciáveis da sessão, com seletor quando houver mais de um. Empresas e autônomos usam o mesmo `business_id`, sem assinatura por integrante e sem nova conta para funcionários públicos.

Reaproveitar `businesses` como tenant e `business_members` como autoridade. Não usar `business_team_members` para login, administração, mensagens ou acesso ao CRM: essa tabela é de apresentação pública e consentimento. Não inferir permissões de JWT user_metadata, slug, endereço, telefone ou parâmetros controlados pelo cliente.

O backend atual diferencia owner/admin/viewer; o portal profissional atual lista owners. Definir matriz explícita do CRM antes da migração: sugestão inicial owner/admin gerenciam, viewer sem escrita (ou sem CRM até leitura limitada ser definida). Rascunho não deve ser excluído apenas por não ser público; suspensão/conta restrita precisa de regra própria aprovada. Nunca aceitar negócio sem vínculo do ator.

### Quatro áreas internas, sem quinta aba principal

| Área interna | Modelo recomendado | Reuso e limites |
| --- | --- | --- |
| Clientes | `crm_clients`: id, business_id, nome, contatos opcionais, observações privadas e timestamps | Cliente comercial não precisa criar usuário. Vinculação opcional à conta autenticada somente com base legítima; não importar toda a agenda/conversas automaticamente |
| Serviços e orçamentos | `crm_estimates`, `crm_estimate_items` e, se necessário, ordens/atendimentos vinculados ao cliente | Reusar catálogo `business_offers` e `services` por referência opcional do mesmo negócio; itens guardam descrição/preço em centavos e versão do orçamento para não mudar o histórico quando oferta/preço mudar |
| Agenda | `crm_appointments`: business_id, client_id, referência ao orçamento/serviço, início/fim, timezone e estado | Reusar fuso MS/PR e horários como sugestão, não como bloqueio inventado. Conflito, reagendamento e recorrência dependem de regra explícita. Não enviar Push/mensagem automaticamente nesta primeira integração |
| Financeiro simples | `crm_entries`: business_id, referência opcional ao cliente/orçamento, receita/despesa, valor em centavos, vencimento, data de baixa e estado manual | Livro de controle do negócio, separado de Asaas, assinaturas, caixa da plataforma e conciliação bancária. Não chamar valor planejado de receita recebida. Sem pagamento/cartão/webhook automático |

### Banco e RLS a preparar em outra tarefa

Todas as linhas privadas recebem `business_id` obrigatório. Usar FKs compostas/constraints para impedir cliente/orçamento/serviço de outro negócio, inclusive quando UUIDs existirem. `WITH CHECK` deve impedir reatribuição a outro tenant; privilégio authenticated sozinho não basta. Reusar checagem real de conta/vínculo, sem conceder escrita direta a anon e sem API pública de dados do CRM. Separar dados públicos atuais dos dados privados comerciais.

Criar índices a partir das consultas: negócio+estado/data, negócio+cliente e agenda por intervalo, com paginação. Operações sensíveis/transições com concorrência otimista, idempotência e auditoria mínima. Definir retenção, arquivamento, exportação, exclusão e acesso administrativo justificado antes de gravar dados pessoais comerciais. Usar schema privado/RPCs ou tabelas expostas com RLS/grants explícitos, conforme modelo revisado; não duplicar autorização no frontend como única defesa.

Mensagens podem abrir a conversa autorizada existente, mas CRM não deve conceder novo acesso nem encaminhar o chat empresarial a funcionário. Associar conversa/cliente/orçamento apenas com titularidade e participants corretos; não copiar texto privado para campo público.

### Critérios antes de escrever a primeira migration do CRM

- Matriz owner/admin/viewer, política de suspensão e clientes sem login definidas.
- Tenant selecionado pela sessão; três rascunhos sem responsável tratados separadamente se precisarem do CRM.
- Modelo/revisão SQL/RLS, isolamento por business_id e relações entre tenants testados.
- Regressões de mensagens, perfil, publicação e gratuidade mantidas.
- Zero mudança de cobrança/Asaas; nenhuma dependência de prazo de três meses.
- Preview com fixtures e testes locais antes de qualquer SQL remoto; revisão/autorização da migration necessária.

A aplicação está preparada para iniciar essa próxima tarefa com esses critérios. Isso não autoriza criar o CRM, migrar dados comerciais ou cobrar usuários nesta auditoria.

## Ajuste da verificação de scroll após integração

O primeiro CI da main com a paginação (`450adf8`, execução 46458181105) expôs uma corrida no teste novo: o DOM inicial podia estar visível antes da conclusão do efeito passivo de scroll, e o teste limpava o contador cedo demais. A sincronização explícita com `act` antes de limpar o contador e após carregar anteriores mantém a asserção negativa integral, sem retries ou espera arbitrária. Não houve alteração funcional adicional. O resultado do CI da revisão final consta na entrega, separado desse registro histórico de falha.
