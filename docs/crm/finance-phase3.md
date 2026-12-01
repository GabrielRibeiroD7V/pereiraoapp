# Minha Gestão — Financeiro manual, fase 3

## Escopo

Branch `feat/minha-gestao-financeiro`, baseada na main publicada `7f7b4fbfa52c0d2061c072d78af7d91a0bf74334` (Agenda #126). Entrada Conta → Minha Gestão → Financeiro, rota existente `/conta/gestao/:businessId/financeiro`. Clientes, Serviços e Agenda preservados, quatro itens na navegação principal do marketplace. Empresas e autônomos com owner/admin legítimo usam a mesma elegibilidade gratuita; não há convite individual, obrigação de publicação ou acesso administrativo global implícito.

Controle manual privado do negócio, separado de assinaturas, Asaas e financeiro administrativo da plataforma. Não processa, cobra, transfere ou devolve dinheiro; apenas registra informações fornecidas pelo responsável. Nenhum dado real de banco/cartão, API financeira, job, Push ou emissão fiscal foi implementado. Notas orientam não incluir números de cartão, senhas ou dados bancários; a RPC recusa campos adicionais como card_number.

## Modelo e integridade

Três tabelas NOVAS em private, sem alteração das tabelas existentes:

- `crm_finance_entries`: receita/despesa prevista, descrição, categoria simples, cliente opcional, ordem concluída opcional, valor total bigint em centavos, vencimento date, observações, estado ativo/cancelado, versão e timestamps.
- `crm_finance_settlements`: baixas positivas e estornos negativos de valor integral da baixa original, data efetiva, método informado, motivo, ator e timestamp. Imutáveis: corrigir por novo estorno; única exceção é anonimização de ator por exclusão em auth.users. Uma baixa só pode ser estornada uma vez. Estorno não é devolução bancária.
- `crm_finance_operations`: request_id por negócio, ator, hash do comando, lançamento e versão, motivo e snapshots privados antes/depois. Uma única operação por versão. Reutiliza `crm_audit` com kind=finance, sem alterar sua estrutura.

View privada `crm_finance_balances`, security_invoker=true, calcula saldo pelo somatório assinado das baixas. Estado visível derivado: pendente, parcial, integralmente recebida/paga ou cancelada. Recibos separados dos módulos anteriores; nenhuma nova permissão nas tabelas da fase 1/Agenda.

Valores positivos em centavos inteiros, até 100.000.000.000 por lançamento; até 10.000 lançamentos por negócio. Datas de 2000 a 2100. Data efetiva não pode estar no futuro no fuso do negócio; estorno não pode anteceder a baixa original. Método é apenas informativo: Pix, dinheiro, cartão, transferência ou outro. Não há número de cartão nem token financeiro. Categorias de despesa: Materiais, Transporte, Aluguel, Energia, Funcionários, Equipamentos, Impostos e Outros.

Edição permitida somente em lançamento ativo SEM histórico de baixas. Após qualquer baixa, preserva valor, cliente, vínculo e vencimento; reversões não apagam esse histórico. Cancelamento exige saldo baixado líquido zero (estornar antes), com motivo. Restauração explícita mantém o mesmo ID e histórico. Cancelados não compõem pendências/previsões, mas suas baixas/estornos históricos continuam no caixa dos respectivos períodos.

### Serviços

Em uma ordem concluída, “Registrar recebimento no Financeiro” abre confirmação de uma previsão com valor editável, vencimento e cliente da ordem. Salvar a previsão NÃO cria baixa. Receber exige outra ação explícita com valor, data efetiva e método. O orçamento e o valor original da ordem não são modificados.

Índice único por negócio/ordem impede outra receita mesmo com outro ID ou nonce. Reabrir o atalho mostra “Abrir lançamento existente”. Receita cancelada de serviço conserva a cota; pode ser restaurada. Ordens de outro negócio/cliente ou não concluídas não são aceitas. Clientes arquivados podem ser vinculados a seu serviço concluído, para preservar o histórico legítimo.

### Segurança

Reutiliza `private.crm_access`: conta ativa, owner/admin em business_members, sessão existente e válida, negócio não excluído/suspenso e moderação. Integrantes públicos da equipe e administradores da plataforma sem vínculo não ganham acesso. RLS nas três tabelas; sem acesso direto anon/authenticated à view/tabelas. Policy por negócio nas entradas e leitura de baixas como defesa adicional; recibos sem policy direta. APIs públicas SECURITY INVOKER authenticated-only: `crm_finance_query` e `crm_finance_command`. Helpers privados privilegiados usam search_path vazio e autorização antes de qualquer leitura/escrita.

FKs compostas garantem negócio/cliente/ordem e negócio/lançamento/estorno. Referência da ordem depende da constraint já instalada na Agenda (`crm_order_client_tenant_key`), sem criar outra constraint em ordens. Tenant/identidade imutáveis. Exclusões não são oferecidas; FKs restringem remoção de dependências.

Advisory lock por negócio igual ao CRM existente, autorização revalidada após adquirir lock, versão otimista (40001), recibo estável por tentativa/ator/payload e unicidade no banco. Retry com ACK perdido não duplica baixa/auditoria; nonce reutilizado com outro payload/ator é recusado. Snapshot de antes/depois preserva alterações monetárias. Baixas/estornos e auditoria paginados em 20 itens, mais recentes primeiro; lista de lançamentos também paginada em 20.

## Caixa, previsões e relatórios

- Recebido e despesas pagas: somatório das baixas/estornos pela data efetiva no período, sem confundir criação ou vencimento com pagamento.
- Resultado realizado: recebido menos despesas pagas, líquido de estornos, calculado no servidor. Pode ser negativo. Agregados do resumo e de cada mês são transportados como strings decimais de centavos e formatados com BigInt, sem divisão monetária em ponto flutuante. Valores individuais continuam limitados a inteiros seguros.
- A receber/a pagar: saldos atuais de TODOS os vencimentos, para os filtros de descrição/tipo/categoria/cliente; esses cards são rotulados explicitamente.
- Previsões: valores integrais dos lançamentos ativos pelo vencimento no período, incluindo já baixados; não somar ao caixa. Não é uma reconstrução histórica de previsões posteriormente canceladas/editadas.
- Evolução mensal: agregados reais retornados pela RPC, recortados no período; caixa e previsões separados. Cancelar não reescreve caixa anterior; estorno posterior entra no mês efetivo posterior.
- Próximos vencimentos: dez saldos pendentes mais antigos (inclui vencidos), de todos os vencimentos para os filtros.
- Filtros de período, descrição, receita/despesa, cliente, categoria, estado e base de data da lista. Situação e base de período afetam só a lista, como explicado na tela; indicadores continuam com todo o caixa do período para os demais filtros. Lista mostra saldo e baixas ATUAIS de cada registro, sem fingir que são totais pagos naquele recorte.

Sem fechamento contábil, importação bancária, anexos fiscais, parcelamento automático ou exportação nesta fase. Controle privado operacional, sem relação com contratação da plataforma.

## Migração proposta — NÃO aplicada

Arquivo `supabase/migrations/20261201015853_mini_crm_finance.sql` (nome gerado pela CLI, timestamp UTC).
SHA-256: `846e522b406ee9e3edbc28b159d2df451527da1991374a45b1e33caf4a493886`.

Transação com lock_timeout=5s. Cria tabelas, view, índices, triggers e funções próprias, sem ALTER/DROP em tabelas existentes ou migração de linhas. A criação de FKs ainda pode adquirir locks breves nas dependências; repetir inspeção imediatamente antes da futura aplicação, e interromper em erro sem reparo automático. Nenhuma migração anterior modificada/reaplicada.

Preflight somente leitura: projeto `yazdjiwaksamizrbqewq`, 40 migrações, última Agenda `20261130200157`, nenhuma tabela/função financeira CRM conflitante, dependências e chave de ordens presentes, sem locks externos nos alvos no instante da consulta. Cinco negócios, um cliente CRM, uma ordem e dois agendamentos preservados. initial_free; zero contratos/pagamentos/solicitações avulsas Production, janelas fechadas, checkout/enforcement false.

CLI Supabase 3.4.0, dry-run:
```text
supabase db push --dry-run --skip-vault --remote=yazdjiwaksamizrbqewq
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20261201015853_mini_crm_finance.sql
```
Resultado esperado/observado: uma migração apenas, seeds=[], roles=[]. Não aplicado SQL remoto, não alterados flags/Secrets/Asaas/HMAC/Push/Production, não gravados dados financeiros fictícios no Supabase.

## Verificações

- Typecheck, build normal e build Preview aprovados; avisos preexistentes sobre imports estáticos/dinâmicos não impedem o build. Projeto não possui script lint.
- Suíte completa: 1.307 testes em 113 arquivos; 20 novos testes de Financeiro (modelo, adaptador RPC e fluxos de interface). Testes de Clientes/Serviços/Agenda preservados.
- Suíte SQL/RLS em PostgreSQL 17 isolado, sem projeto remoto; owner/admin, viewer/terceiros/anon/sessão revogada e administrador global sem vínculo, FKs, integridade de ordem/cliente, payloads, centavos, datas, parciais, excesso, estorno único, motivos e snapshots, caixa por mês, histórico paginado, cancelamento/restauração, tenant imutável e gratuidade.
- Cinco cenários de conexões PostgreSQL concorrentes reais com espera de lock observada: retry idêntico de baixa; pagamentos concorrentes/versionamento; estorno concorrente único; duas solicitações diferentes para a mesma ordem; revogação do vínculo enquanto uma gravação espera o lock. Suite da fase 1 e Agenda repetida depois de instalar o Financeiro localmente.
- 63 verificações visuais: sete telas em 320, 360, 375, 393, 430, 768, 1024, 1440 e 1920 px. Sem overflow horizontal da página/diálogo, inputs de ao menos 16px e quatro itens na navegação principal; salvar alcançável após scroll no celular.

Capturas de Chromium local com DADOS SINTÉTICOS: [resumo celular](../screenshots/minha-gestao-financeiro/finance-summary-393.jpg), [lançamentos desktop](../screenshots/minha-gestao-financeiro/finance-entries-1440.jpg), [relatórios](../screenshots/minha-gestao-financeiro/finance-reports-393.jpg), [formulário](../screenshots/minha-gestao-financeiro/finance-form-393.jpg), [baixa parcial](../screenshots/minha-gestao-financeiro/finance-settle-393.jpg), [estorno](../screenshots/minha-gestao-financeiro/finance-reverse-393.jpg), [detalhe/histórico](../screenshots/minha-gestao-financeiro/finance-detail-1440.jpg) e [métricas completas](../screenshots/minha-gestao-financeiro/layout.json). Não são evidência de iPhone físico nem persistência remota.

## Arquivos

`src/crm/finance/`: modelo, adaptador RPC, provider/hooks, resumo/filtros/relatórios, formulários e detalhes/baixas/estornos; estilo e testes. `App.tsx` conecta provider sem alterar autenticação; `CrmPage.tsx` habilita o quarto módulo; `ServiceViews.tsx` adiciona somente o atalho explícito para ordens concluídas. Testes anteriores apenas atualizam expectativa de Financeiro habilitado. Fixtures locais em src/test/financeFixture.ts e scripts/fixtures/crm/entry.tsx, QA em scripts/crm-qa.mjs; SQL/testes/concorrência separados.

## Roteiro de homologação futura

1. Revisar PR, hash, CI e dry-run exclusivo; obter autorização ESPECÍFICA de aplicação do SQL. Reconfirmar locks/dependências, aplicar só esta migração e read-back das três tabelas vazias, RLS, grants, FKs/view/triggers/RPCs e histórico (41 entradas se nenhuma outra migração for aplicada antes).
2. Usar o Preview NORMAL com conta proprietária e negócio legitimamente vinculado. Sem RPC, o módulo mostra indisponibilidade segura, não um formulário financeiro falsamente operacional. `/qa/minha-gestao/` demonstra dados SINTÉTICOS em localStorage desse navegador e nunca comprova persistência no Supabase.
3. Com autorização específica para lançamentos sintéticos no negócio de homologação: cadastrar receita prevista de R$150,00, cliente sintético opcional, vencimento; salvar/reabrir e confirmar recebido=zero. Registrar baixa de R$50,00 hoje via Pix informado; saldo=R$100,00. Registrar o restante em outra baixa; status recebida e saldo zero.
4. Cadastrar despesa de R$30,00/Materiais; baixa de R$10,00, saldo R$20,00. Conferir caixa líquido de R$140,00 para esse conjunto sintético, previsões separadas, filtros e evolução mensal. Não confundir com valores reais ou testes Asaas.
5. Estornar uma baixa com motivo e data válida, verificar saldo reaberto e preservação da original, sem tentar movimentar dinheiro. Cancelar apenas depois de líquido baixado zero; restaurar mesmo ID; confirmar auditoria antes/depois e paginação. Não excluir dados diretamente.
6. A partir de ordem concluída existente, criar receita somente após confirmar formulário; checar valor original inalterado, nenhuma baixa automática e reabrir atalho sem duplicação. Repetir só retry autorizado pela UI, sem manipular banco ou gerar pagamentos.
7. Segunda conta legítima: agenda/CRM anterior não permanece, URLs/IDs de outro negócio negados; viewer sem permissões administrativas. Não criar vínculos artificiais ou acessar dados de terceiros. Reconfirmar initial_free e zero mudanças financeiras da plataforma.
8. iPhone/Safari/PWA do Preview: teclado decimal brasileiro, datas, scroll, safe area, botões, modais e reabertura. Teste físico e persistência remota permanecem PENDENTES até aplicação e sessão autorizada. Não conceder permissões Push.

Manter PR em rascunho, sem merge. A publicação depende de revisão do SQL, autorização específica, homologação autenticada e confirmação física. Esta fase não ativa monetização do Pereirão.


## Revisão final do PR #127 — 30/11/2026

O hash inicial solicitado `aa81bc514023b7a22c548c2cf00fa30b3c3c8fe6b0331f217e17bc37ac7753fb` foi conferido antes de qualquer edição. Foi encontrado e reproduzido um defeito em valores agregados extremos: Number(JSON de 9010000000000001 centavos) perde um centavo, e a formatação antiga de 9007199254740991 centavos por divisão por 100 exibe final ,90 em vez de ,91.

Correção limitada à fronteira de cálculo/transporte/exibição: resultado realizado calculado no PostgreSQL, agregados serializados como texto decimal de centavos, formatação exata por BigInt. Nenhum limite, tabela, RLS, grant, assinatura de RPC, regra de baixa/estorno, monetização ou dado operacional foi alterado por essa correção. Contrato JSON de summary ganhou result_cents e valores monetários textuais; usar o Preview do commit atualizado com a versão corrigida da proposta. O Financeiro ainda não existe no banco remoto, portanto nenhum contrato já implantado foi substituído.

[Diff integral da migração desde 8affdb5](finance-migration-review.diff). **O hash da proposta mudou; o hash antigo não corresponde mais ao SQL a implantar.** O novo hash acima precisa de revisão e autorização específica antes de qualquer aplicação. Não aplicar nesta rodada.

Regressões acrescentadas: formatação exata acima do limite numérico JS, resultado vindo do servidor, livro-caixa local de grande volume com baixas e estornos em meses diferentes (saldo líquido válido), caso isolado R$150 previsto → baixa R$50 → saldo R$100 → baixa R$100 → saldo zero; despesa R$30 → baixa R$10 → saldo a pagar R$20 e resultado realizado R$140, sem incluir os outros fixtures. Tudo em PostgreSQL descartável, sem gravações remotas.

A segurança foi verificada no código e com SQL/RLS local: owner/admin ligados a sessão válida; viewer e terceiros negados; administrador global sem acesso implícito; conta e negócio suspensos negados; identidade/tenant imutáveis; nenhuma fonte de autorização em equipe pública; APIs privadas fora do marketplace. O teste concorrente revoga a associação depois que o comando passa pela primeira autorização e fica bloqueado no advisory lock; a segunda autorização rejeita a escrita (42501), sem registro criado. Nenhuma suspensão, associação ou sessão real foi alterada.

Preflight remoto desta revisão: projeto ACTIVE_HEALTHY correto, 40 migrações, última Agenda, dependências/chave composta de ordem presentes, zero objetos novos conflitantes, zero ordens órfãs, nenhum lock externo nos alvos nem sessão bloqueada no instante da consulta. Dry-run exclusivamente a migração do Financeiro, seeds=[]/roles=[]. Gratuidade initial_free e financeiro da plataforma desativado preservados. É uma fotografia: repetir imediatamente antes da futura aplicação.

Estado técnico: proposta corrigida apta à revisão/aplicação controlada futura; implantação bloqueada até autorização explícita do NOVO hash. Persistência autenticada e teste físico iPhone não foram executados nem declarados aprovados. O roteiro acima permanece o aceite necessário.
