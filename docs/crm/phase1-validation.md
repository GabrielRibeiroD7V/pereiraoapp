# Evidências — Minha Gestão Fase 1

Branch: `feat/minha-gestao-phase1`. Base: `8ddd4fe46f1cae2600a96d014ec63f471240ead0`. O PR é em rascunho, sem merge e sem SQL remoto.

## Migração proposta

`supabase/migrations/20261130161722_mini_crm_phase1.sql`

SHA-256:

```text
da7dcb0c220edaf0ca729028b6eeb09b2efab836d70cfd8fc19daa8dbeb7a869
```

Criada pelo comando oficial `supabase migration new mini_crm_phase1`, CLI 3.4.0. Opções `db push --help` verificadas nesta sessão/fluxo antes do dry-run; skip-vault e alvo remoto explícito preservados.

Saída do preflight remoto:

```text
Target: project pereiraoapp (yazdjiwaksamizrbqewq) · production
Initialising login role...
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261130161722_mini_crm_phase1.sql
{"upToDate":false,"dryRun":true,"migrations":["20261130161722_mini_crm_phase1.sql"],"seeds":[],"roles":[],"message":"Finished supabase db push.","target":{"kind":"linked","project_ref":"yazdjiwaksamizrbqewq","project_name":"pereiraoapp","environment":"production"}}
```

Consulta somente de leitura no projeto correto: 38 migrations anteriores, zero tabelas CRM, zero RPCs CRM, nenhuma colisão de `crm_offer_tenant_key`; dependências Auth sessions id/user_id/not_after presentes. Quatro negócios existentes preservados. `initial_free`, zero assinaturas Production, zero pagamentos Production e zero janelas avulsas abertas.

Mudanças não destrutivas: tabelas novas privadas, funções/grants específicos, índices e uma chave única aditiva em ofertas (ID já é PK). Não publica, apaga, transforma ou transfere nenhum negócio ou usuário. Não altera gatilhos financeiros, valores públicos, sessões, Push ou Storage.

## Testes locais

- `npm test -- --maxWorkers=2`: 1.261 testes/106 arquivos aprovados, incluindo 31 novos testes CRM.
- `npm run typecheck`: aprovado.
- `npm run build`: aprovado. Mantém apenas os avisos anteriores de imports dinâmicos também estáticos. Build sem VERCEL_ENV=preview não contém entrada QA CRM nem a chave de armazenamento sintético.
- `VERCEL_ENV=preview npm run build`: aprovado; gera `/qa/minha-gestao/` com Supabase URL/chave removidas na definição do build. Essa demonstração não valida gravação remota.
- `PG_BIN=/opt/homebrew/opt/postgresql@17/bin npm run test:sql`: suíte completa aprovada, com 41 asserções CRM e dois ensaios de concorrência real em conexões separadas do PostgreSQL local. Nenhum URL remoto aceito pelo executor SQL.
- `node scripts/crm-qa.mjs`: 63 casos em 320, 360, 375, 393, 430, 768, 1024, 1440 e 1920 px; nenhum overflow horizontal; quatro abas principais em todos os casos; campos de formulário com fonte >=16px; botão de salvar orçamento acessível no scroll do modal móvel; zero exceções JS/solicitações remotas. Não é teste físico em iPhone/Android.
- `git diff --check`: aprovado. O projeto não possui script próprio de lint.

### Isolamento e integridade exercitados

Owner/autônomo/empresa, admin operacional com dois negócios, viewer negado, visitante negado, terceiro negado, falta de sessão, revogação e suspensão. RLS continua negando viewer mesmo com grant direto concedido temporariamente apenas no teste. Transferência de business_id é rejeitada mesmo para gestor dos dois tenants.

FKs compostas rejeitam cliente, oferta e serviço de outro negócio. Snapshot de descrição/preço persiste após mudança e remoção da referência pública. Subtotal é arredondado no banco em centavos, inclusive quantidade 1,001; valores negativos e precisão excedida são rejeitados. Gravação inválida de itens reverte também título/versão anteriores.

Retry idêntico não duplica cliente ou auditoria; nonce reaproveitado com payload distinto é negado; duas conexões concorrentes aguardam o lock e geram um único cliente; atualização obsoleta retorna 40001 sem sobrescrever a vencedora. Um orçamento aprovado gera só um serviço mesmo com duas tentativas distintas.

Componentes: cadastro/edição/pesquisa/arquivamento/restauração, histórico, workflow de orçamento e serviço, cálculo, duplicidade de clique, erro após confirmação perdida e retry com mesmo request_id, mudança de tenant e resposta atrasada de conta anterior. Dados sintéticos, nenhuma operação em usuários reais.

## Capturas reais da renderização sintética

`docs/screenshots/minha-gestao-phase1/`: entrada na Conta, resumo, clientes, serviços, orçamento e formulários em 393 e 1440 px; captura adicional da ação final no formulário móvel. `layout.json` contém as medidas por largura/cenário. Logo e navegação oficiais reutilizadas; sem redesenho da Home/admin.

## Pendências antes de implantação

1. Revisão deste PR, do hash e da política de retenção/exclusão em `phase1.md`.
2. Autorização específica da migration; read-back e ensaio real autenticado no Preview após aplicação aprovada. Não confundir persistência sintética do Preview com Supabase.
3. Homologação física Safari/PWA no iPhone, teclado, safe area e retorno ao app. Emulação Chromium aprovada não substitui esse aceite.
4. Revisão final para merge, somente depois das etapas anteriores. Agenda e Financeiro continuam indisponíveis operacionalmente.
5. Três rascunhos legados sem responsável continuam sem acesso; nenhum dono será atribuído automaticamente. Sua regularização exige comprovação/autorização própria.

CI, SHA final e URL do Preview são registrados no corpo do PR após o push. Nenhuma ativação financeira, Secret, HMAC, integração Asaas ou assinatura foi modificada.
