# Minha Gestão — elegibilidade para todas as contas

Revisão em 30/11/2026. PR #125, branch feat/minha-gestao-phase1. Sem mudança de migração, RLS ou regras comerciais.

## Causa comprovada

O banco tinha dois usuários com profiles, mas apenas um com business_members: owner de um autônomo publicado. A segunda conta tinha perfil pessoal e zero vínculos, portanto não era um segundo profissional elegível. Profiles guarda a identidade pessoal; não atribui autoridade sobre businesses. A RPC crm_businesses utiliza a sessão real e business_members. Não há e-mail/UID fixo, exigência de administrador da plataforma, assinatura, convite manual, publicação ou aprovação individual.

Três rascunhos antigos sem proprietário permanecem intactos:

- f790de1a-68a5-41fe-86fc-6c56ea32ac0a — autônomo/draft.
- 2f47ee53-719a-4aa8-b64c-0acf78874917 — autônomo/draft.
- 2f98a47f-8f2d-484f-8b3f-83c702c8b03a — empresa/draft.

Não há como inferir seus responsáveis a partir do nome público. Não foram atribuídos a qualquer conta.

## Ensaio real com segundo proprietário

Após a autorização adicional do responsável para um teste, foi usado o cadastro normal na sessão legítima da segunda conta, no Preview normal do commit 8828ad3 (não a página QA). Criado um único negócio claramente sintético:

- ID: ef12c99d-860c-47b5-a1c7-00009cd236cc.
- Nome: Empresa de homologação CRM — não publicar.
- Tipo empresa, status draft, owner legítimo da segunda conta criado atomicamente pelo cadastro existente.
- Categoria Tecnologia e cidade Mundo Novo/MS; sem telefone, Instagram, CNPJ ou endereço pessoal, sem fotos nem oferta pública.
- Descrição informa que é um cadastro sintético que não atende clientes reais e deve permanecer em rascunho.

Ao salvar, Minha Gestão apareceu automaticamente na Conta, antes de qualquer aprovação/publicação. Dashboard e lista de clientes abriram; quatro contadores e lista zerados, inclusive após recarregar. O cliente, orçamento e ordem da primeira conta não apareceram. Mesmo após tornar-se owner da empresa de teste, acessar o ID do negócio da primeira conta continuou negado. A guia foi devolvida ao dashboard autorizado da segunda empresa.

Nenhum novo cliente CRM foi criado na segunda empresa. O ensaio anterior permanece: cliente arquivado 1fd53fb8-26d6-4670-af71-7299c3c0ae12, orçamento aprovado 1b79d1ef-7fbb-42e9-bc88-e0c204be0d64, ordem concluída ba4c95a7-60e8-4547-a425-5046048566a0; R$ 150,00 em escrituração, sem cobrança. O negócio sintético fica em rascunho para auditoria e teste físico; não será apagado ou publicado automaticamente.

## Defeito adicional de interface corrigido

CrmEntry tratava carregamento, ausência de vínculo e erro como a mesma coisa: retornava null. Assim uma falha de rede/RPC podia fazer o acesso de um profissional elegível desaparecer sem explicar ou permitir retry.

Agora informa carregamento e, se houver falha, mostra mensagem segura e Tentar novamente. O link só aparece depois de a RPC confirmar negócios gerenciáveis. Resposta vazia continua sem card; viewer/suspenso/terceiro não ganham acesso por retry. Nenhuma alteração de autorização ou dependência do perfil público proprietário foi introduzida.

Duas regressões falharam antes e passaram depois (erro/retry e carregamento). Outros quatro casos usam identidades e negócios distintos com UUIDs aleatórios, sem e-mail/admin da plataforma, cobrindo empresa/autônomo × owner/admin. A lista profissional pública é vazia no fixture, demonstrando que ela não determina a elegibilidade CRM. O backend real continua sendo a autoridade; fixtures não são prova de RLS.

## Matriz de validação

| Cenário | Evidência |
| --- | --- |
| A, owner de negócio | Sessão real, autônomo publicado: fluxo completo cliente/orçamento/ordem/arquivo persistido na rodada anterior |
| B, outro owner | Sessão real distinta, empresa em draft: cadastro normal, card automático, dashboard/clientes e recarga aprovados |
| C, autônomo | Sessão real A e SQL isolado de segundo owner autônomo em draft, sem admin invitation |
| D, sem negócio | Segunda conta antes do cadastro: card ausente, perfil pessoal disponível, URL indevida negada; não confundir com falha de autorização |
| E, dois negócios | Componentes com seletor e descarte do tenant anterior; SQL owner/admin de dois tenants, FKs e identidade imutável |
| F, viewer/suspenso | SQL/RLS isolado nega viewer, conta/negócio suspenso e sessão revogada; nenhum papel real alterado para simular |
| Logout/troca | Ensaio real da rodada anterior: logout removeu dados, login de segunda identidade sem cliente anterior, URLs do primeiro negócio/orçamento negadas |

SQL isolado recebeu oito novas asserções: segunda conta owner antes de qualquer convite, autônomo, draft não publicado, dashboard acessível, escrita privada B, negação de IDs de B em A mesmo para gestor de ambos e negação para owner A sem vínculo B. Total 58 asserções CRM + dois ensaios de concorrência. Nada foi executado com fixtures no banco remoto.

Testes UI: seis novos, total esperado da suíte 1.267 / 107 arquivos. Primeira execução completa encontrou falha intermitente no teste preexistente de cancelamento da foto da equipe; reexecução isolada passou 13/13 e a suíte completa seguinte passou 1.267/1.267. Nenhum código da equipe/foto foi alterado para esconder a falha. Typecheck/build/CI e responsividade finais registrados no PR.

## Pendências de publicação

É necessário concluir o aceite físico no Safari/PWA do iPhone no Preview normal atualizado. Não usar o PWA oficial nem /qa/minha-gestao/ como evidência desse commit. A instalação em domínio diferente exige sessão própria. Verificar card na segunda conta elegível, dashboard, seletor, navegação, formulário/teclado, scroll/safe area, modal de orçamento e reabertura. Não declarar teste físico pela emulação Chromium.

A publicação permanece condicionada aos testes essenciais e físicos solicitados. Manter rascunho até esse aceite; não interpretar autorização de criar um rascunho sintético como autorização para expor dados de outro negócio ou ignorar controles do repositório.

Asaas, Push, HMAC, Secrets financeiros, assinaturas e gratuidade indefinida permanecem preservados. Nenhuma migração nova/reaplicada; SHA-256 da CRM permanece da7dcb0c220edaf0ca729028b6eeb09b2efab836d70cfd8fc19daa8dbeb7a869.
