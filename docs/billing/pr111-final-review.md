# PR #111 — reconciliação e revisão final

Auditoria de 29/11/2026, exclusivamente de leitura remota. Projeto confirmado `yazdjiwaksamizrbqewq`. Base main `f343e2fe6c739473940b0e415ff520050528d5c7`, incluindo #112, correções até #119 e horários #87. Branch atualizada por merge normal, sem conflitos e sem force push. Não houve merge na main nesta rodada.

## Os relatórios descrevem momentos e solicitações diferentes

O relatório B era um retrato anterior à conclusão: às 05:55:57 UTC de 28/11 a solicitação Pix havia sido recuperada para authorized. O registro atual comprova uma terceira reivindicação de criação às 06:04:46 UTC, seguida de checkout, eventos e conciliação. O relatório A do cartão pertence a OUTRA solicitação, criada às 06:17:58 UTC. Nenhuma relação foi inferida somente por valor ou pelo nome do pagador.

| Modalidade | Solicitação | Checkout | Pagamento | Estado atual no Supabase | Bruto | Líquido da conciliação armazenada |
|---|---|---|---|---|---|---|
| Pix | dd279b98-de7c-4eeb-8253-fd95e2564bc4 | 762247f6-3aab-4ce3-b903-a7994bc9bceb | pay_0_ck5fnu7x0d6xzc | paid / RECEIVED | R$ 19,90 | R$ 18,91 |
| Cartão | 8b78f3e7-5b26-4a7e-b485-611788cb5045 | 41911adf-e534-4d84-ae86-d5307bcad897 | pay_0_5s86jb2zaip13u | paid / CONFIRMED | R$ 19,90 | R$ 19,02 |

Ambos estão explicitamente em **sandbox**. Os IDs informados pelo responsável correspondem exatamente ao cartão. Os eventos CHECKOUT_CREATED/PAID carregam a referência da respectiva solicitação; eventos PAYMENT_CREATED e PAYMENT_RECEIVED/CONFIRMED vinculam pagamento ao checkout. Não há troca de referências entre modalidades. O consentimento e created_at do Pix original permanecem preservados, diagnóstico nulo e lease encerrado.

Auditoria Pix: name_rejection_recovered às 05:34:15 UTC (log 108269826), payer_rejection_recovered às 05:55:57 UTC (log 108278750), payment_reconciled às 06:06:33 UTC. Cartão: payment_reconciled às 06:19:21 UTC. Últimas consultas persistidas: Pix 06:10:46 UTC, cartão 06:24:28 UTC. Não executei nova conciliação que alterasse esses timestamps.

## Webhook, persistência e limites da evidência

O receptor direto está ACTIVE v54, mesma função/versão antes e depois desta auditoria. Logs históricos de 28/11, 05:55–06:30 UTC, contêm dez POST HTTP 200 para o receptor exclusivo; a inbox possui oito eventos únicos, quatro por solicitação, todos processed. As reentregas são compatíveis com deduplicação (PK ambiente/evento); não há linhas duplicadas ou pendentes. Não recuperei os corpos históricos de ACK e não enviei evento para simular deduplicação agora. A idempotência é testada no PostgreSQL e em testes automatizados isolados.

A sessão legítima do painel oficial Asaas Sandbox foi consultada em leitura: o pagador sintético existente mostra uma cobrança Pix e uma de cartão de R$ 19,90, sem assinatura ou parcelamento; o detalhe do cartão mostra Confirmada. Nenhum botão de receber, simular, editar, remover ou criar foi acionado.

A API key está cadastrada como sensível na Vercel e não pôde ser recuperada para GET local; não houve tentativa de contornar essa proteção. Portanto os valores líquidos acima são os snapshots de conciliação por API **já armazenados**, não uma nova consulta financeira oficial nesta auditoria. Não foi alegada confirmação pelo webhook isolado. Documentação oficial: [consulta de cobranças](https://docs.asaas.com/reference/listar-cobrancas) e [Checkout](https://docs.asaas.com/reference/criar-novo-checkout).

## Código e defeito corrigido

Escopo do #111: compatibilidade do token Sandbox com o receptor direto, limite de 30 caracteres no item, pré-validação do pagador, inspeção administrativa, duas recuperações históricas estreitas e atualização do painel após erro. Nome atual: “PEREIRÃO — teste avulso”. Checkout DETACHED, uma modalidade e um item de R$ 19,90, sem dados de cartão ou recorrência.

Falha comprovada em teste: o gate Preview aceitava colisão do token/HMAC com credenciais Production; o caminho Production também deixava de detectar igualdade com o token Sandbox contendo whitespace ASCII externo. Corrigido exclusivamente no backend avulso: rejeição de reutilização entre ambientes nos dois sentidos. A normalização continua limitada ao token configurado Sandbox; header recebido e token Production permanecem exatos. Comparação timingSafeEqual preservada. Não alterados HMACs, digests, tokens, regex Production ou Secrets. Três novas regressões isoladas cobrem esses casos; os testes falharam antes da correção e passaram depois.

Timeout, resposta ambígua ou falha após reivindicar criação permanecem uncertain e não autorizam retry automático. Pagador incompleto é rejeitado antes de start/POST. Recuperações exigem HMAC, administrador legítimo/original, confirmação, logs históricos fixos, mesma solicitação/pagador/consentimento/valor, ausência de checkout/pagamento/evento/lease, janela fechada e auditoria única. Hoje o Pix já pago não é elegível a nova recuperação. Não há reset genérico.

Conciliação consulta API e verifica pagador, checkout, pagamento, modalidade, valor, ausência de assinatura/parcelamento, status e estornos. Notificação não é prova financeira suficiente; falhas de consulta não viram paid. Não alterados o receptor direto, webhook legado ou contratos.

## Banco e permissões

36 versões aplicadas, sem duplicação ou pendência. `db push --dry-run --skip-vault --remote=yazdjiwaksamizrbqewq` retorna upToDate=true, migrations=[], seeds=[], roles=[]. Nenhum push real ou SQL de alteração foi executado.

As duas migrações do PR (`20261128052010`, `20261128054927`) já estão aplicadas. SQL do histórico equivalente aos arquivos (desconsiderando comentários/formatação/separadores), corpos das RPCs iguais, SECURITY DEFINER com search_path vazio e índices de auditoria única presentes. Não reaplicar nem criar novas migrações para integrar o código.

EXECUTE para anon/authenticated nas RPCs HMAC é intencional para o cliente publishable servidor-servidor; não concede escrita direta. HMAC válido, nonce/replay, administrador confirmado e escopo da recuperação são verificados dentro da função. Requests/events/audit privados têm RLS e nenhum INSERT/UPDATE/DELETE direto para usuários comuns. Testes SQL cobrem assinatura inválida, falta de privilégio, replay, administrador incorreto, Production, janela aberta, estado incompatível, concorrência e repetição.

## Gratuidade e configurações

- phase=initial_free, sem prazo automático; mensalidade futura configurada em 1990 centavos.
- new_contracts_enabled=false, contracting_ready=false, checkout_enabled=false e enforcement_enabled=false.
- Zero assinaturas e pagamentos Production; duas solicitações Sandbox preexistentes, nenhuma nova.
- Janelas Sandbox/Production fechadas (enabled_until=null).
- ASAAS_ADMIN_ONEOFF_SANDBOX_RECEIVER_ENABLED=false comprovado pelos metadados do Secret; valor secreto não exposto.
- Flags de habilitação avulsa Sandbox e webhook ausentes em feat/oneoff-sandbox; flags financeiras Production ausentes. O opt-in legado ASAAS_SANDBOX_ENABLED de feat/asaas-sandbox é de outro fluxo/branch e não foi alterado.
- A chave Sandbox tem escopo Preview/Production preexistente; isso não habilita cobrança. O backend Production exige chave/ambiente próprios e flags explícitas; o código mantém fail-closed. Reduzir esse escopo é melhoria futura de configuração, fora desta revisão.
- max_extension_days=90 em configuração legada de extensões desabilitadas não define duração de initial_free e não é apresentado como prazo comercial.

## Verificações e decisão

1.139 testes unitários/integração aprovados, incluindo 97 do backend avulso; autenticação, idempotência, recuperação, timeout, conciliação, isolamento e UI. Typecheck/build aprovados, com avisos preexistentes de chunking. SQL/RLS PostgreSQL 17 descartável aprovado, inclusive horários e recuperações. Snapshot inicial de migrações validado. CI e Preview devem estar verdes no SHA final indicado na descrição do PR.

**Pronto para integração controlada quando CI/Preview do SHA final estiverem aprovados.** O merge somente entrega o código e reconcilia no repositório duas migrações já aplicadas; não ativa pagamentos. Não foi feito merge nem deploy Production. Esta revisão não homologa cobrança real, taxas futuras, novos contratos ou pagamentos em Production. Ativação futura continua exigindo autorização administrativa e contratação explícita.

Evidência sanitizada: `pr111-audit-20261129.json`. Registros históricos anteriores foram preservados e identificados como snapshots; a descrição do PR foi atualizada para não apresentar authorized/zero pagamentos como situação atual.
