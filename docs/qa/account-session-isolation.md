# Isolamento do estado privado ao trocar de conta

Auditoria de 30/11/2026 sobre a main `fa6cf3300ad5ca9550d58cd687b8308f73da0759`.

## Defeito comprovado

Na aba Conta, o estado `businesses` permanecia montado depois de A → B, enquanto a consulta de B aguardava resposta. O seletor, o perfil selecionado e o link de dados empresariais ainda apontavam para o negócio de A. Nas rotas privadas, uma consulta profissional iniciada por A podia continuar sem refazer a consulta para B e redirecionar ao negócio anterior. Isso é retenção indevida de estado no cliente; não foi demonstrado bypass das permissões do banco.

Dois testes novos falharam antes da correção: o negócio anterior continuava na Conta e a central profissional nunca carregava o negócio da nova identidade.

## Correção

- `AccountPage` reinicia seu conteúdo por ID da conta; os caches já existentes continuam separados por usuário.
- `RequireAuth` reinicia a subárvore privada ao mudar o ID do usuário. Revalidação/renovação da mesma conta preserva os formulários.
- Respostas atrasadas da identidade anterior são descartadas na desmontagem pelos controles existentes.

Sem alteração de RLS, grants, RPCs, autenticação, tokens, dados, layout, financeiro ou SQL remoto. Quatro regressões cobrem a remoção imediata de negócio/link antigo, resposta atrasada após logout/login, consulta profissional pendente e preservação de formulário da mesma conta.
