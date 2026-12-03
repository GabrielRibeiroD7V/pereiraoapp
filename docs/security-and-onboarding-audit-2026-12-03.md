# Auditoria incremental: segurança e fluxo de cadastro — 03/12/2026

> Escopo: repositório `GabrielRibeiroD7V/pereiraoapp`, landing, fluxo de cadastro profissional e verificações **somente leitura** no Supabase oficial `yazdjiwaksamizrbqewq`. Não é certificação abrangente de segurança nem pentest.

## Linha de base anterior às mudanças deste PR

- Branch padrão: `main`. Não foi identificada branch com nome contendo `lovable`; não inferir sincronização automática. Repositório GitHub público.
- Última CI de `main` inspecionada: [run 47176334692](https://github.com/GabrielRibeiroD7V/pereiraoapp/actions/runs/47176334692) — `success`, commit `e751ccbd123e1622df6600bb92389db8026d5a8c`.
- Frontend: Vite + React 19 + TypeScript, `react-router-dom`, `@supabase/supabase-js`; landing Vite separado, `landing/`; API Vercel `api/*.ts`; funções Edge/migrations em `supabase/`; testes Vitest e SQL PostgreSQL 17 nativo na CI.
- Comandos de CI: `npm ci`, `npm run typecheck`, `npm test`, `npm run test:migrations`, `npm run build`, mais `scripts/test-sql.mjs`. Sem baseline local neste ambiente; logs da CI são evidência indireta.
- O `README.md` contém descrições históricas desatualizadas (por exemplo, 'listagem ainda não consulta dados reais'); não usar como prova de configuração atual.
- Configuração pública: `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`; cliente em `src/lib/supabase.ts` valida URL oficial e prefixo de chave publishable. O Auth do navegador mantém sessão por PKCE, `persistSession: true`. Isso não significa cookie HttpOnly; requer contenção de XSS e CSP.
- Landing → app: `landing/index.html` e `landing/vite.config.mjs`. Cadastro profissional: `src/pages/ProfessionalRegistrationPage.tsx`; upload: `src/work/ProfilePhotoPicker.tsx` e `src/work/repository.ts`; autorização também depende do backend.

## Evidências de banco (consultas somente leitura)

- Supabase: **28/28 tabelas `public` com RLS habilitada**, **57/57 `private` com RLS habilitada**. **44 migrations** registradas.
- Storage: seis buckets de negócio/pessoal inspecionados são privados, limite de objeto **5 MiB**: `business-offers`, `business-portfolio`, `business-posts`, `business-profile`, `business-team`, `personal-posts`.
- `public.post_offer_links`: RLS ativa sem policy; `anon`/`authenticated` também **não têm SELECT** via grant na tabela. Não é evidência de exposição; linter indica apenas que não há política.
- Políticas de amostragem verificadas: `businesses` exige `private.can_manage_business(id)` em `USING` **e** `WITH CHECK` no UPDATE; `portfolio_items` e `services` exigem proprietário para INSERT/UPDATE/DELETE; backups usam `user_id = auth.uid()` em `USING` e `WITH CHECK`. Para posts, SELECT do dono difere do SELECT público conforme `private.work_post_is_public`. Essas políticas reduzem risco de BOLA nesses caminhos, mas não substituem teste intercontas completo.
- `public.offers_query(include_private=true)` verificada com condição `private.can_manage_business(target_business)`; leitura pública limita itens ativos com perfil público. `public.public_work_posts` filtra por `private.work_post_is_public`. Não foram encontradas falhas evidentes de autorização nessas **duas RPCs inspecionadas**.
- `private.profile_photo_command` exige `private.can_manage_business(target_business)` antes de alterar armazenamento/metadados; aceita rascunho pertencente ao usuário. O servidor verifica `mimetype=image/webp` e tamanho 1..5 MiB na finalização. Teste real de upload em dispositivos ainda pendente.
- Security Advisors: **51 avisos INFO** de tabelas com RLS sem policy (majoritariamente `private`), **11 avisos WARN** para `SECURITY DEFINER` executáveis por `anon`, **43 WARN** executáveis por `authenticated`, e **1 WARN** para proteção contra senhas vazadas desabilitada/não habilitada. Lint não prova exploração.
- As 11 RPCs `public` acessíveis por `anon` e SECURITY DEFINER usam `search_path` fixado vazio (checado em catálogo), incluindo RPCs de leitura/feed/busca e funções servidor de pagamento com parâmetros de assinatura. A mera exposição é insuficiente para concluir IDOR ou bypass. É necessário examinar as condições de autorização e assinatura em cada implementação antes de revogar EXECUTE.

## Falhas de usabilidade confirmadas

**U1 — Foto no onboarding (alta / fricção):** antes do PR, `ProfessionalRegistrationPage` só oferecia foto depois de publicar, apesar de já existir `ProfilePhotoPicker`. Fluxo passa a oferecer a foto **opcional na etapa final, antes de publicar**. O provisionamento de rascunho ocorre somente quando a pessoa escolhe essa opção; a postagem não é publicada prematuramente. Usa autenticação e Storage existentes. Publicação segue exigindo validações anteriores, WhatsApp e confirmação.

**U2 — Serviço após publicar (alta / fricção):** o sucesso da publicação não conduzia o usuário ao primeiro serviço ou foto de trabalho. Atalhos contextuais agora direcionam ao formulário de serviço e à inclusão de foto, sem criar conteúdo em nome do usuário.

**U3 — Landing / CTA (média):** cabeçalho e hero usam palavras diferentes para chegar ao mesmo aplicativo. Ajusta o cabeçalho para **Abrir aplicativo**, mantendo um único clique ao domínio oficial e sem prometer instalação direta via navegador da landing.

## Riscos de segurança identificados (não declarar vulnerabilidade explorável sem testes)

- **S1 — Revisar privilégios dos SECURITY DEFINER (prioridade alta):** existe superfície externa confirmada de execução de 11 funções com privilégios elevados como `anon`. Requer revisão individual do corpo SQL, autorização por tenant/identidade e das verificações HMAC, nonce, timestamp para APIs financeiras. Não houve ataque nem execução de RPC mutadora.
- **S2 — Proteção contra senhas vazadas (prioridade média):** alerta do Supabase Auth sugere habilitar a checagem de senhas comprometidas, após verificar disponibilidade e política de onboarding. Requer alteração de configuração externa; não pertence a este PR.
- **S3 — Defesa em profundidade contra XSS (prioridade média):** `vercel.json` contém `Referrer-Policy: no-referrer` e `X-Content-Type-Options: nosniff`, mas nenhuma CSP declarada nesse arquivo. Uma CSP requer inventário de scripts, fontes, workers, Supabase e integrações; não aplicar `default-src 'self'` cegamente, pois quebraria funcionalidade.
- **S4 — Abuso no cadastro (prioridade média):** `private.create_business` verificada com checagem `auth.uid()`, inserção de owner vinculada ao usuário e cidade ativa. O corpo dessa função não contém limite por usuário; verificar se há proteção em outro nível e avaliar quotas/rate limit em testes isolados. Não é IDOR comprovado.
- **S5 — Dependências (não avaliado suficientemente):** o workflow usa `npm ci` com lockfile, porém ainda não há resultado de `npm audit` neste relatório. Avaliar alertas por caminho de exploração antes de qualquer atualização.
- **S6 — Escopo não coberto:** não foi realizado teste adversarial de todas as RPCs, pen-test de upload, auditoria completa dos `server/*`, revisão de cada policy por operação, injeção SQL de todas as migrations, análise de tokens em logs e acessibilidade completa. Não inferir ausência de falhas dessas lacunas.

## Alterações deste PR

- Onboarding: botão opcional para foto/logo antes da publicação, usando `ProfilePhotoPicker` e rascunho privado apenas mediante escolha, sem upload automático; após publicar, atalhos para serviço e trabalho.
- Landing: CTA de topo enfatiza a entrada no app.
- Teste de regressão direcionado ao rascunho opcional sem duplicação.
- **Nenhuma migration, policy, segredo, configuração de produção ou dado remoto alterado.**

## Critérios de publicação

1. `npm ci`, `npm run typecheck`, `npm test`, `npm run test:migrations`, `npm run build` e SQL-RLS devem passar na CI.
2. Inspecionar diffs e validar Preview em dispositivos reais: cadastro sem foto; com foto (iPhone HEIC/JPEG e Android), navegação anterior, retomada após refresh; foto só visível após publicar; serviço e portfólio; sessão e ausência de vazamento intercontas.
3. Nunca fazer merge ou publicar se a CI falhar. Não usar dados pessoais como teste. Não publicar pelo Lovable automaticamente.
4. Ações separadas: revisão dos RPCs privilegiados, análise de abuso, CSP controlada e configuração de senhas comprometidas. Não desabilitar fluxos financeiros sem plano de contingência.

## Referências

- [GitHub Actions baseline](https://github.com/GabrielRibeiroD7V/pereiraoapp/actions/runs/47176334692)
- [Supabase security advisor / lints](https://supabase.com/docs/guides/database/database-linter)
- [Códigos: cadastro](https://github.com/GabrielRibeiroD7V/pereiraoapp/blob/main/src/pages/ProfessionalRegistrationPage.tsx)
- [Códigos: config de headers](https://github.com/GabrielRibeiroD7V/pereiraoapp/blob/main/vercel.json)

Obs.: os dados de banco e advisors acima foram verificados pontualmente em 03/12/2026; podem mudar com migrations futuras. Não foi executado teste destrutivo nem acesso a dados de clientes.
