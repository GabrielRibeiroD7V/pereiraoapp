# P0 — isolamento das políticas RLS do Supabase Storage

Data: 03/12/2026
Escopo: issues #145 e #146, exclusivamente `storage.objects` e os seis buckets privados do PEREIRÃO.

## Diagnóstico comprovado

Policies permissivas da mesma operação são combinadas por `OR` no PostgreSQL. Portanto, dois guards como `bucket_id <> 'business-posts'` e `bucket_id <> 'business-profile'`, quando registrados como `PERMISSIVE`, autorizam qualquer linha: para um objeto de um bucket, pelo menos o predicado negativo do outro bucket é verdadeiro.

O histórico local pretendia vários guards como `RESTRICTIVE`, mas a auditoria do catálogo do projeto oficial encontrou guards negativos registrados como `PERMISSIVE`. A regressão `storage_policy_composition_before.sql` reproduz esse estado somente em PostgreSQL 17 descartável. Com objetos sintéticos, ela prova:

- leitura anônima nos seis buckets por composição OR;
- upload anônimo órfão em `business-offers`, que não possui trigger de INSERT específico;
- atualização e exclusão de objetos entre buckets;
- nenhuma consulta a arquivos, metadados ou usuários reais.

Isso comprova a falha de autorização. Não comprova exploração histórica nem acesso efetivo a dados reais.

## Matriz de autorização preservada

Todos os buckets continuam `public=false`. “Público” abaixo significa SELECT autorizado por RLS para gerar/usar a URL conforme o contrato do Storage; não significa bucket público.

| Bucket | Visitante / conta terceira — SELECT | Proprietário — SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- | --- |
| `business-portfolio` | Somente mídia `ready` visível por perfil/post público | `pending`, `ready` e `deleting` do próprio negócio conforme RLS de metadados | Dono, caminho preparado em `pending` | Negado; objetos imutáveis | Dono, somente em `deleting` |
| `business-posts` | Somente foto `ready`, selecionada e ligada a post público | Fotos do próprio negócio, inclusive rascunho autorizado | Dono, foto preparada em `pending` | Negado | Negado |
| `business-profile` | Somente retrato `ready`, atual e de perfil publicado | Retratos preparados/prontos do próprio negócio | Dono, retrato preparado em `pending` | Negado | Negado |
| `business-offers` | Somente imagem `ready`, atual, de oferta ativa/pública | Imagens das ofertas do próprio negócio | Dono, imagem preparada em `pending` | Negado | Negado |
| `business-team` | Somente retrato `ready`, atual, ativo, consentido e de empresa publicada | Retratos da própria equipe | Dono, retrato preparado e conta habilitada | Negado | Negado |
| `personal-posts` | Somente imagem `ready`, selecionada e ligada a publicação pessoal pública | Imagens próprias, inclusive rascunhos autorizados | Autor, imagem preparada em `pending` | Negado | Autor, somente em `deleting` e post em exclusão |

As suítes específicas também cobrem moderação, conta suspensa, perfis/postagens em rascunho e publicados, estados `pending`, `ready` e `deleting`, proprietário, administrador da plataforma, conta terceira e visitante.

## Correção

A migration `20261203190511_storage_rls_policy_isolation.sql`:

1. remove os guards negativos por bucket;
2. mantém as policies permissivas positivas já usadas pelos fluxos legítimos;
3. instala dispatchers `AS RESTRICTIVE`, separados por papel quando necessário, para SELECT, INSERT, UPDATE e DELETE;
4. decide a autorização dentro de um único `CASE bucket_id` por operação, evitando que condições de buckets diferentes sejam somadas por OR;
5. mantém objetos imutáveis para clientes e limita exclusões aos dois ciclos de vida que já as suportavam;
6. não altera buckets, objetos, metadados, credenciais ou dados de usuários.

Uma policy permissiva ampla criada deliberadamente no teste não consegue ultrapassar os novos gates restritivos.

## Testes e evidências

- `storage_policy_composition_before.sql`: reproduz a falha auditada com role switching real.
- `storage_policy_isolation.sql`: verifica catálogo, seis buckets, visitante, conta B, proprietário, SELECT/INSERT/UPDATE/DELETE e leitura pública legítima.
- `scripts/test-sql.mjs`: aplica a migration P0 no ponto final do histórico e executa antes/depois no cluster temporário sem TCP.
- As suítes de cada recurso continuam exercitando uploads e estados de mídia no ponto correspondente do histórico de migrations.

Comando local:

```sh
PG_BIN=/opt/homebrew/opt/postgresql@17/bin npm run test:sql
```

O runner cria um cluster temporário, não aceita URL de conexão e remove o diretório ao terminar.

## Plano de implantação

1. Capturar, somente para auditoria, `pg_policies` de `storage.objects` e a configuração dos seis buckets antes da aplicação.
2. Validar backup/PITR disponível e janela de baixa movimentação de mídia.
3. Aplicar a migration versionada primeiro em ambiente de homologação conectado ao mesmo contrato de Storage.
4. Confirmar no catálogo que os sete dispatchers `storage_six_buckets_*_guard` são `RESTRICTIVE` e que os guards negativos legados não existem.
5. Executar smoke tests de leitura pública e de upload/finalização como proprietário para cada bucket; confirmar negações para visitante e segunda conta.
6. Aplicar em produção pelo processo autorizado do Supabase. O merge do código, por si só, não executa SQL.
7. Monitorar respostas 401/403/404 do Storage e falhas de upload/finalização. Não alterar RLS para contornar erros; investigar papel, estado e metadado.

## Rollback

A migration é transacional e não modifica dados. Se a homologação detectar regressão:

1. interromper temporariamente novos uploads;
2. em uma migration de rollback revisada, remover os sete dispatchers;
3. recriar a topologia anterior com cada guard explicitamente `AS RESTRICTIVE` — nunca como policy permissiva negativa;
4. repetir a consulta a `pg_policies` e os smoke tests antes de reabrir uploads.

Não é necessário restaurar objetos ou tabelas, pois a correção não move nem exclui arquivos.

## Riscos residuais

- A suíte SQL simula PostgreSQL/RLS, não o servidor HTTP/S3 completo do Supabase Storage; homologação deve exercitar upload, download/listagem e URLs assinadas.
- Drift futuro de policies ainda exige monitoramento do catálogo. Os dispatchers resistem a novas policies permissivas amplas, mas uma alteração que os remova ou recrie incorretamente pode reabrir a falha.
- Service role continua ignorando RLS por desenho; chaves privilegiadas devem permanecer somente no backend confiável.
- A análise não afirma ausência de acesso indevido histórico e não acessou logs ou objetos reais para investigá-lo.
