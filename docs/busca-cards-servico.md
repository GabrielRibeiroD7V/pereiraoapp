# Cards de serviço repetidos na busca

Na aba **Tudo**, a busca retornava separadamente o serviço e a publicação profissional relacionada. O serviço já tinha preço ou orçamento, contatos e capa quando disponível. O projeto tinha o título e o link da publicação.

A migration `20261206174245_deduplicate_search_service_cards.sql` usa a associação gravada com a oferta ativa. Se não houver associação aplicável, identifica cópias pelo mesmo prestador e título normalizado. O serviço mantém os campos de preço, orçamento, contatos e foto e recebe a relevância da publicação, para continuar localizável quando o visitante digita o título do projeto.

A deduplicação ocorre antes da paginação e respeita os filtros existentes. Projetos independentes e aqueles sem serviço ativo continuam em **Tudo**. A aba **Projetos** preserva as publicações, que também continuam acessíveis no perfil e por link. A migration altera a consulta, sem alterar registros ou RLS. Trabalhos de perfis profissionais públicos recebem os contatos já públicos do prestador. Se houver um serviço ativo vinculado, o trabalho usa o preço dele. Sem preço, o card exibe **Sob orçamento**. Publicações sem um perfil profissional público mantêm a apresentação atual.

Após autorização, aplicar a migration e testar a busca por “adesivos” no domínio oficial. Conferir as abas **Tudo**, **Projetos** e **Serviços**, os contatos e a apresentação de preço fixo. Se precisar reverter, restaurar a definição de `public.search_discovery` da migration `20261206130000_publish_work_services.sql` com uma nova migration.
