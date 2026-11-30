# Minha Gestão — Agenda, fase 2

## Entrega e limites

Branch `feat/minha-gestao-agenda`, baseada na main `3d8f7178e2010a9750e52414645031ee602d6823` (fase 1 publicada). Entrada: Conta → Minha Gestão → Agenda; rota existente `/conta/gestao/:businessId/agenda`. Mantidos os quatro itens da navegação principal; Financeiro continua indisponível.

Criação com cliente existente ou pelo mesmo formulário de cliente da fase 1; vínculo opcional de ordem do mesmo cliente/negócio; título, descrição, observações privadas, início e término. Edição e reagendamento de compromissos agendados; transições agendado → em andamento/concluído/cancelado e em andamento → concluído/cancelado. Histórico e auditoria preservados, sem exclusão. Concluir um atendimento não modifica a ordem, orçamento ou valores.

Modos mensal, semanal, diário e lista cronológica, pesquisa e filtros de data/status. Páginas de 20 registros; marcadores mensais contam todos os resultados filtrados. Na semana, compromissos de múltiplos dias aparecem uma vez, no primeiro dia visível, com início e término explícitos. Lista inicialmente de 90 dias, ajustável até um ano (limite da RPC: 370 dias). Histórico por cliente/ordem cobre todo o período suportado, também paginado.

Horários gravados como instantes UTC com fuso IANA do negócio: `America/Campo_Grande` ou `America/Sao_Paulo`. A configuração de atendimento existente é a fonte principal, seguida da UF da cidade. Almoço, jornadas noturnas e 24h produzem aviso fora do expediente, sem impedir gravação. Datas suportadas: 2000–2100, precisão de minuto e duração máxima de sete dias. Datas locais ambíguas/inexistentes por horário de verão histórico são recusadas no formulário; limites de calendário avançam até o primeiro minuto válido quando meia-noite não existe.

## Migração proposta — NÃO aplicada

Arquivo: `supabase/migrations/20261130200157_mini_crm_agenda.sql`.

SHA-256: `2074f707c79984395bf3efa37b038b79fd7d05c95775abfbc70980b35e8374a8`.

- Duas tabelas privadas novas: `crm_appointments` e `crm_appointment_operations` (recibos de idempotência).
- Constraint aditiva `crm_order_client_tenant_key` em `private.crm_orders`, para FK composta que exige o mesmo negócio, ordem e cliente. Nenhuma linha, status ou valor da fase 1 é alterado. A criação do índice/constraint requer lock; transação usa `lock_timeout=5s` e deve ser aplicada em janela adequada, sem reparo automático se falhar.
- FKs compostas, índices por negócio/data/status/cliente/ordem, tenant e identidade imutáveis, RLS nas duas tabelas, sem acesso direto de anon/authenticated.
- Duas RPCs públicas SECURITY INVOKER, apenas authenticated: `crm_agenda_query` e `crm_agenda_command`. Helpers privados com SECURITY DEFINER, search_path vazio e autorização pela função existente `private.crm_access`; wrappers internos de consulta/escrita também verificam acesso. Helpers de contexto, horários e conflitos não recebem execução direta de usuários.
- Owner/admin legítimos com sessão válida; viewer, anônimo, terceiros, sessões revogadas e negócio suspenso negados. Equipe pública não concede autorização.
- `business_id` é fixo; nunca recebido como campo editável. Ordem de outro cliente ou tenant é rejeitada no banco.
- Sem grants públicos, cron, notificações, alterações de Asaas, assinaturas ou configuração de gratuidade.

## Concorrência, conflitos e retomada

Cada gravação usa o mesmo advisory lock por negócio da fase 1 e revalida autorização. A versão otimista rejeita edição obsoleta com SQLSTATE 40001. Chave de idempotência estável por tentativa/payload e ator: retry após perda de resposta não duplica compromisso ou auditoria; reuso com outro payload/ator é rejeitado.

Sobreposição usa intervalos semiabertos e somente compromissos agendados/em andamento. O primeiro envio devolve a lista atual e token de revisão, sem gravar. Após confirmação explícita, a RPC recalcula sob lock; mudança concorrente exige nova revisão. O token é um identificador de versão da revisão, não autenticação nem segredo. A identidade e versão permitem futura integração de lembretes, mas nenhuma fila ou tarefa é criada nesta fase.

## Preflight remoto de leitura — 30/11/2026

Projeto confirmado `yazdjiwaksamizrbqewq`. Histórico remoto: 39 migrações, fase 1 presente; objetos de Agenda ainda ausentes; dependências CRM/horários existentes; sem colisão da constraint. Uma ordem existente (tabela com índices: 98.304 bytes). Cinco negócios e dois usuários preservados. Política `initial_free`, zero contratos/pagamentos Production e janelas financeiras fechadas no read-back inicial.

CLI Supabase 3.4.0; comando executado somente em dry-run:

```text
supabase db push --dry-run --skip-vault --remote=yazdjiwaksamizrbqewq
Target: project pereiraoapp (yazdjiwaksamizrbqewq) · production
Initialising login role...
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261130200157_mini_crm_agenda.sql
{"upToDate":false,"dryRun":true,"migrations":["20261130200157_mini_crm_agenda.sql"],"seeds":[],"roles":[],"message":"Finished supabase db push.","target":{"kind":"linked","project_ref":"yazdjiwaksamizrbqewq","project_name":"pereiraoapp","environment":"production"}}
```

Nenhuma aplicação, reparo de histórico, escrita operacional ou alteração de Secrets/flags remotas foi realizada.

## Testes e evidências

- `npm run typecheck`: aprovado.
- `npm test -- --maxWorkers=2`: **1.287 testes, 110 arquivos aprovados**, incluindo 20 testes novos de Agenda. Um teste pré-existente de cancelamento de foto (`Presence.test.tsx`) apresentou intermitência em rodadas anteriores; a rodada completa final passou, sem exclusão ou alteração desse teste.
- `npm run build` e `VERCEL_ENV=preview npm run build`: aprovados. Avisos existentes de importação dinâmica também estática não impedem o build.
- `PG_BIN=/opt/homebrew/opt/postgresql@17/bin npm run test:sql`: suíte SQL/RLS completa em PostgreSQL isolado, incluindo horários, autorização, isolamento, FKs, estados, auditoria, retries e preservação da ordem.
- Três testes adicionais com conexões PostgreSQL concorrentes reais: inserção sobreposta exige revisão após commit concorrente; retry simultâneo produz um compromisso/uma auditoria; reagendamento obsoleto retorna 40001 e preserva vencedor.
- `AGENDA_QA=1 QA_OUTPUT=docs/screenshots/minha-gestao-agenda node scripts/crm-qa.mjs`: **54 cenários aprovados**, seis telas em 320/360/375/393/430/768/1024/1440/1920 px. Sem overflow horizontal, diálogos dentro do viewport, inputs de ao menos 16px e quatro itens na navegação principal.
- Projeto não possui script lint; não declarar lint executado.

Capturas reais do frontend renderizado em Chromium local, com dados sintéticos e sem conexão operacional: [mensal celular](../screenshots/minha-gestao-agenda/agenda-month-393.jpg), [semanal desktop](../screenshots/minha-gestao-agenda/agenda-week-1440.jpg), [formulário celular](../screenshots/minha-gestao-agenda/appointment-form-393.jpg), [salvar após scroll](../screenshots/minha-gestao-agenda/appointment-form-bottom-393.jpg), [resultados de layout](../screenshots/minha-gestao-agenda/layout.json). Não são testes físicos de Safari/iPhone/Android nem comprovação de persistência remota.

## Arquivos e implantação controlada

Frontend novo em `src/crm/agenda/` (modelo/fusos, repositório RPC, provider, formulário, visualizações e estilo). Integração em `App.tsx`, `CrmPage.tsx`, `ClientViews.tsx`, `ServiceViews.tsx`; extração do formulário existente para `ClientForm.tsx`; botões de paginação explicitamente type=button para uso seguro em formulários. Testes/fixtures isolados em `src/test/agendaFixture.ts`, testes de Agenda, `supabase/tests/mini_crm_agenda.sql` e `scripts/test-agenda-concurrency.mjs`; QA local mantém dados sintéticos separados das consultas reais.

O Preview normal consulta RPCs reais e apresenta indisponibilidade segura enquanto a migração não estiver aplicada. `/qa/minha-gestao/` é demonstração sintética exclusiva de Preview; não comprova persistência. Não inserir fixtures no Supabase.

Antes de homologação real: revisar PR e hash; obter autorização específica; repetir preflight exclusivo e verificar locks; aplicar somente esta migração; read-back de constraints/grants/RLS/RPCs e integridade dos dados; então testar o Preview normal com proprietário legítimo e cliente sintético autorizado. Validar criar/reabrir/editar/reagendar/concluir/cancelar, vínculo de ordem, concorrência e segunda conta sem vínculo. No iPhone/Safari e Android reais: teclado, scroll, safe area, salvar, reabrir e troca de contas. Testes físicos e persistência remota permanecem pendentes. Manter PR em rascunho, sem merge, até homologação e decisão do responsável.

A produção permanece intacta; gratuidade indefinida, Financeiro reservado e nenhuma notificação automática habilitada.
