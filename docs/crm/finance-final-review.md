# Revisão final — PR #127

Revisão do commit original `8affdb57ab54f9501f1b5a541e980dddceb6524f`, mantendo a mesma branch. [Arquitetura, regras, procedimentos e roteiro](finance-phase3.md). [Diff do SQL](finance-migration-review.diff).

## Conclusão

Migração tecnicamente revisada e corrigida, preparada para revisão do novo hash e aplicação futura controlada. **Nenhum SQL remoto aplicado; nenhum merge.**

Hash original conferido: `aa81bc514023b7a22c548c2cf00fa30b3c3c8fe6b0331f217e17bc37ac7753fb`.

Novo SHA-256: `846e522b406ee9e3edbc28b159d2df451527da1991374a45b1e33caf4a493886`.

A mudança no SQL acrescenta somente cálculo de resultado realizado e transporte exato dos agregados em strings de centavos. RLS, grants, tabelas, limites e regras de integridade permanecem iguais à proposta revisada. Os valores individuais continuam em bigint e o restante das contas permanece em PostgreSQL numeric/bigint. Interface usa BigInt para formatação, nunca Number/100 para moeda. Valores previstos não entram no caixa.

## Verificações e evidências

- Três tabelas privadas e view invoker, sem grants diretos a usuários comuns; wrappers públicos invoker authenticated-only e helpers privados privilegiados com search_path vazio e crm_access.
- Clientes/ordens e estornos vinculados por FKs compostas; tenant/identidade imutáveis; receita única por ordem mesmo cancelada; apenas ordens concluídas elegíveis, sem baixa automática ou alteração do orçamento.
- Ledger de baixas/estornos imutável, motivo, snapshots e auditoria por versão; cancelamento exige líquido baixado zero; restauração mantém ID. Valores negativos só por estorno integral de uma baixa própria, uma vez.
- Versão otimista e nonce por ator/payload, lock por negócio e revalidação depois da espera. Cinco cenários concorrentes reais locais aprovados.
- Suspensões de conta/negócio, viewer, terceiro, administrador global sem vínculo, URLs/IDs de outro tenant, sessão revogada e troca de conta cobertos localmente; não são alegação de nova homologação de duas contas no banco real.
- 1.307 testes/113 arquivos; typecheck, build normal e Preview; SQL/RLS com regressões de Clientes/Serviços/Agenda após instalar Financeiro; 63 verificações visuais locais em 320–1920 px.
- Caso isolado de resultado R$140 e contraprova de precisão com 9010000000000001 centavos em um mês e estorno no mês seguinte passaram no banco local. Nenhum fixture enviado ao remoto.

## Preflight remoto de leitura

Projeto `yazdjiwaksamizrbqewq` ACTIVE_HEALTHY, PostgreSQL 17.12. 40 migrações, última `20261130200157`. Objetos do Financeiro ausentes; sem colisões ou ordens órfãs, dependências e constraint de ordem presentes. Sem locks incompatíveis no instante consultado. Cinco negócios, um cliente, uma ordem e dois agendamentos preservados.

```text
supabase db push --dry-run --skip-vault --remote=yazdjiwaksamizrbqewq
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261201015853_mini_crm_finance.sql
```

Resultado estruturado: uma migration, seeds=[], roles=[]. Não usados include-all ou reparos. initial_free, checkout/enforcement false, zero contratos/pagamentos/solicitações avulsas Production e janelas fechadas. Nenhuma mudança em Secrets, HMAC, Push, Asaas ou Production.

## Aplicação futura e riscos remanescentes

1. Revisar o diff e autorizar explicitamente o novo hash. Fixar checkout no commit final do PR, confirmar working tree/hash, projeto/histórico e locks.
2. Repetir dry-run com skip-vault e alvo explícito; parar se aparecer outra migração/seed/role/divergência.
3. Somente nessa rodada futura autorizada, aplicar `supabase db push --skip-vault --remote=yazdjiwaksamizrbqewq` pela CLI revisada, sem include-all/seed/roles. Transação mantém lock_timeout=5s. Esse comando de aplicação NÃO foi executado nesta revisão.
4. Read-back: nova versão no histórico, três tabelas vazias, RLS/grants/view/FKs/índices/triggers/RPCs e integridade das fases existentes. FKs podem adquirir locks breves; timeout limita espera por lock, não toda a execução. Parar e investigar se houver erro, sem rollback destrutivo ou reparo automático.
5. Homologar no Preview normal ATUALIZADO com proprietário legítimo e autorização específica para registros sintéticos. Executar roteiro de receita/despesa/R$140/estorno/cancelamento/restauração/ordem/duplicidade/segunda conta, sem dados de terceiros ou movimentação financeira.
6. No Safari/PWA real do iPhone do Preview, testar valores brasileiros, teclado decimal, datas, modais, scroll, safe area, salvar/reabrir e troca de conta. Não confundir com o PWA de produção nem com `/qa/minha-gestao/`, que usa dados sintéticos locais.
7. Manter rascunho e sem merge até validação autenticada e física. O backend e frontend corrigidos precisam ser homologados juntos. Não existe integração Asaas nesta fase do CRM.
