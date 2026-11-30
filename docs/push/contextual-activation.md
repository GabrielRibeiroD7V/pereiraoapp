# Ativação contextual de notificações Push

**Atualização de segurança:** o estado atual da correção de logout está em [session-isolation.md](session-isolation.md). As evidências Chrome abaixo pertencem à referência `c986e13` e não homologam o protocolo novo. A migração original está aplicada e a Edge remota agora é v41 e a migração adicional foi aplicada após autorização específica. Ver o relatório atualizado para separar implantação técnica de homologação física.

Base main `78cda8dc39b940a22de2b55619a22377220c59a3` (#87, #111, #112). Branch `feat/contextual-push-activation`.

## Infraestrutura reutilizada e auditoria em leitura

PwaController/PwaProvider e banner de instalação aprovado; SW `/sw.js`; PushManager/Notification; RPC de chave pública; tabela privada message_push_subscriptions; operações de registro/remoção existentes; fila transacional/realtime; Edge message-push e seu filtro de destinos de Push; limpeza de endpoints 404/410. Nenhuma nova biblioteca, chave, serviço financeiro ou tabela.

Supabase correto `yazdjiwaksamizrbqewq`: três inscrições preexistentes, RLS ativo, tabela sem leitura direta por anon/authenticated. Vault contém os três nomes de configuração VAPID pública/privada e segredo do webhook; nenhum valor foi impresso. RPC de chave pública acessível só a authenticated; configuração privada, destinos e remoção de endpoints expirados restritos a service_role. Fila SQL já ignora o próprio remetente e envia para os participantes corretos. Não foram enviadas mensagens, notificações de teste ou inscrições fictícias ao projeto remoto. Uma inscrição real do Chrome foi criada e validada com o titular, conforme a seção de homologação abaixo.

## Convites e permissões

O banner original não foi redesenhado. Instalação continua prioritária quando oferecida; não há dois banners automáticos competindo. iPhone/iPad no navegador não pedem Push antes da instalação, mesmo que exponham parte das APIs. Navegadores compatíveis sem oferta nativa de instalação podem mostrar Push. O usuário também pode ativar pelo gerenciamento manual no navegador compatível.

Novo convite usa a base visual `.pwa-install`, sino (sem duplicar marca), borda ciano, texto exato solicitado, fundo claro e marinho. Posição fixa respeita a navegação e não muda posições/gradiente da Home. Só aparece em oportunidades públicas já reconhecidas pelo mecanismo existente, após atraso, fora de campos/teclado/modais. Dismiss adia por sete dias, por conta/dispositivo; não bloqueia o acesso manual. Desativação explícita mantém opt-out local até ativação manual bem-sucedida.

O provider central compartilha o estado entre banner, Conversas e Configurações. Não instala listener de push adicional, contador ou notificação local; SW continua sendo o único consumidor de eventos push. Reconsulta ao retornar/focar, sem pedir permissão. Troca de conta descarta resultados antigos. Pedidos de ativação duplicados no mesmo provider são bloqueados.

- Não solicitado: convite e ação manual, nenhuma autorização automática.
- Ativado: exige permissão granted, inscrição válida e confirmação no servidor para a conta e chaves atuais. Banner desaparece apenas após salvar e reconferir.
- Negado: orientação para ajustes manuais; nenhuma repetição automática do prompt nativo.
- Não suportado/iOS não instalado: sem botão Push inoperante; instalação/orientação nas configurações.
- Erro: não declara sucesso; permite retry manual. Falha ao desativar oferece retry de desativação, não reativação acidental.
- Visitante: login existente com next validado para `/conta/configuracoes/notificacoes`; é necessário novo toque após entrar, preservando o gesto exigido pelo navegador.

A permissão nativa é solicitada no início do clique, antes dos awaits de rede/worker. Chaves do navegador são obtidas no PushManager, sem dados de cartão ou qualquer configuração financeira. Chamadas de rede/worker têm timeout e inscrição existente é reutilizada. Opt-out remove e confirma somente a inscrição deste dispositivo/conta; não revoga permissões do sistema nem altera outros aparelhos.

Rotas: Conta → Opções da conta → Configurações (`/conta/configuracoes`) → Notificações (`/conta/configuracoes/notificacoes`). Conversas reutiliza o mesmo controle.

## Migração aplicada e conferida

`supabase/migrations/20261130031355_message_push_confirmation.sql`

SHA-256 `4015af995a7cc8a3e43faa5d204438f9ef17d048d4fb911866b7bff301c78844`.

Necessidade: o cliente anterior verificava somente getSubscription; isso não prova persistência, vínculo com a conta atual nem igualdade das chaves. A tabela é privada, então não se amplia SELECT de endpoints/chaves para resolver isso.

Uma única RPC `message_push_subscription_control`: valida auth.uid, expected_user e conta habilitada; retorna somente booleano. Check compara inscrição própria e, quando fornecidas, as chaves atuais; save/remove reutilizam as funções existentes. O expected_user impede que uma troca de conta durante um await atribua silenciosamente a inscrição à nova sessão. Registro continua idempotente por endpoint. Conta diferente não consegue consultar a inscrição de outra ou removê-la; ativação explícita pode vincular o endpoint do dispositivo à conta que está usando-o, conforme a operação já existente.

SECURITY DEFINER com search_path vazio, EXECUTE somente authenticated, sem novos grants na tabela, backfill, alteração de negócios, mensagens, contratos ou assinaturas. Clientes antigos continuam usando as RPCs existentes. Migração atômica com lock_timeout de cinco segundos.

Preflight remoto: 36 migrações anteriores reconhecidas, dependências conferidas e RPC nova ausente, sem colisão. Hash integral confirmado. Dry-run com projeto explícito e skip-vault listou exclusivamente este arquivo:

```text
Would push these migrations:
 • 20261130031355_message_push_confirmation.sql
```

Aplicação autorizada executada exclusivamente pela CLI versionada no projeto `yazdjiwaksamizrbqewq`. Histórico registra `20261130031355 / message_push_confirmation`. Read-back confirmou conteúdo, SECURITY DEFINER, search_path vazio, anon sem EXECUTE e authenticated com EXECUTE. Três inscrições preservadas após o SQL. Novo dry-run: `upToDate: true`, `migrations: []`. Sem reparo de histórico, backfill ou reaplicação de migrations antigas. Testes SQL/RLS isolados novamente aprovados; não foram usadas sessões inventadas no banco remoto.

## Privacidade e clique

Edge e SW propostos mostram “PEREIRÃO” e aviso genérico de nova mensagem, sem nome/texto privado na tela bloqueada. Edge não transmite esses campos ao serviço Push. Helper rejeita destino inválido e envio ao próprio remetente; filtro egress anterior preservado. Worker também oculta conteúdo de payloads legados e só abre caminhos de conversa UUID da própria origem. Clique foca conversa já aberta sem apagar resposta em edição; se houver formulário privado, abre outra janela. Nada muda na persistência/envio das mensagens ou na contagem real de não lidas.

Comparação com a versão implantada v39: autenticação própria pelo header interno, VAPID, RPCs service_role, filtro de destinos e limpeza 404/410 preservados. Implantada exclusivamente `message-push`, ACTIVE **v40**, com `verify_jwt=false` preservado (a função autentica pelo segredo interno existente). Read-back dos três arquivos coincide integralmente com o repositório. Não foram alterados Secrets, VAPID ou outras funções.

HTTP real, sem envio de mensagem: GET → **405 method_not_allowed**; POST sem segredo → **401 unauthorized**; POST com segredo deliberadamente inválido → **401 unauthorized**. Logs internos confirmaram uma chamada GET/405 e duas POST/401 na v40. Não foi usada autenticação interna legítima para enviar um payload de mensagem, nem foi enviada notificação de teste. Payload genérico compatível com workers anteriores; nenhum conteúdo privado é transmitido ao provedor Push por esta versão.

## Verificações executadas

- 1.178 testes unitários/integração, em 98 arquivos: permissões, consentimento/gesto, inscrição sem persistência, falha/retry, identidade, ausência de autorização anônima, retorno/login, prioridade dos banners, adiamento/expiração, opt-out, mensagens, autenticação, PWA e privacidade/clique do SW.
- Typecheck, build e snapshot inicial de migrações aprovados. Sem script lint disponível. Avisos preexistentes de chunking no build não impedem compilação.
- PostgreSQL 17 descartável: isolamento, anon negado, expected_user divergente, chaves desatualizadas, idempotência, remoção própria, falta de SELECT privado e manutenção de initial_free.
- Layout real renderizado com dados e permissões simulados em 320/360/393/430/768/1024/1440 px: scrollWidth igual à largura, banner inteiramente dentro da tela e 14 px acima da navegação. Capturas/medidas: `docs/screenshots/push-activation/`.
- Fixture local identificada (`node scripts/push-preview.mjs`) não solicita autorização nativa, registra endpoint ou envia Push. Ativar/reabrir/configurações e prioridade iPhone foram conferidos nela. Não equivalem a iPhone/Android físicos.

## Homologação real e pendências antes do merge

Preview protegido de referência: `https://pereirao-h6dfij23s-77badblock-5101s-projects.vercel.app`, READY no commit `3d09e60c68648d6a696268c819d60856647eded9`. CI verify/sql-rls e Vercel aprovados. O acesso Vercel não foi tornado público. A infraestrutura SQL/Edge é compartilhada com o aplicativo oficial; apenas o frontend continua no Preview.

No Chrome real, o acesso protegido às configurações redirecionou para `/entrar?next=%2Fconta%2Fconfiguracoes%2Fnotificacoes`. O titular entrou pessoalmente e retornou à rota correta. A tela mostrou “Ativar notificações”; nenhum prompt automático ocorreu ao entrar. O clique explícito abriu o prompt nativo “Mostrar notificações”, cuja confirmação ficou com o titular. Depois, a tela real mostrou **“Notificações ativadas neste dispositivo”**. Recarregar manteve esse estado. O contador remoto passou de três para quatro inscrições, sem consultar endpoints ou chaves.

Desativação real pelo botão: a tela voltou a “Ativar notificações” e a contagem retornou a três. Reativação real, com permissão já concedida: a tela confirmou novamente e a contagem retornou a quatro, sem criar uma quinta inscrição. Home carregou categorias/perfil/feed e não exibiu convite Push já ativado. O percurso Conta → Opções da conta → Configurações → Notificações foi conferido e manteve o estado ativado. Evidência real: `docs/screenshots/push-activation/chrome-real-enabled.jpg`. Não se trata de fixture. As três inscrições anteriores foram preservadas; a quarta é a inscrição consentida deste Preview/Chrome. A permissão/inscrição é específica desta origem do Preview e não prova ativação no domínio oficial.

Isso comprova o caminho autenticado real save/check/remove no backend e a persistência após recarregar e navegar. Não comprova entrega de notificação, reabertura após encerrar o navegador ou troca de conta. Nenhum JWT, endpoint ou chave de inscrição foi copiado para relatórios.

Os testes de propriedade entre duas contas são automatizados em PostgreSQL descartável. A validação remota com duas sessões legítimas e o ciclo completo de troca de contas ainda precisam ser executados; não se substitui isso por SET ROLE ou JWT fictício remoto. Na referência `c986e13`, o logout não desvinculava automaticamente uma inscrição antiga: a ativação explícita pode transferir o endpoint para a conta atual. Em dispositivo compartilhado, verificar logout/troca antes do merge; não declarar ausência de notificações da conta anterior sem essa comprovação. Este PR não adiciona uma promessa de desvinculação no logout.

Roteiro físico, somente com duas contas legítimas consentidas e sem publicar conteúdo:

1. No iPhone real, abrir o Preview autorizado e instalar pelo Safari; abrir pelo ícone. Confirmar prioridade da instalação e ativação apenas por toque. No Android e desktop, usar navegador com Push disponível; não confundir user-agent emulado com aparelho real.
2. Em Conta → Configurações → Notificações, ativar, confirmar “Notificações ativadas”, reabrir/recarregar e verificar persistência e ausência do convite. Conferir que a inscrição só confirma a conta atual, sem expor endpoint/chaves.
3. A conta A envia para B mensagens consentidas, uma por cenário: aplicativo aberto, segundo plano e fechado. Registrar horário, estado do app, aviso do sistema genérico, destinatário correto, contagem de não lidas e uma única entrega por mensagem/dispositivo. Não iniciar esses envios nesta etapa técnica.
4. Tocar no Push e confirmar a conversa correta, sem apagar formulário ou resposta em edição. Desativar só este dispositivo, verificar ausência de entrega, reativar explicitamente e confirmar persistência.
5. Testar logout/login, conta diferente no mesmo dispositivo e retorno à anterior. Confirmar que não há entrega indevida; documentar eventual necessidade de desvinculação no logout antes de liberar merge. Permissão negada/revogada deve mostrar orientação e permitir nova consulta, sem prompt automático.

**Aprovado no Chrome real:** retorno após login, permissão por clique, confirmação da inscrição, persistência após recarga/navegação, desativação/reativação e gerenciamento pela Conta. **Pendente:** iPhone, Android, entrega desktop, reabertura após encerrar, estados aberto/segundo plano/fechado, clique real, destinatário, duplicação e troca entre duas contas legítimas. O recebimento antigo de Push no iPhone em outra rodada não homologa este fluxo novo. Manter #120 em rascunho e sem merge até comprovar os cenários necessários.

Compatibilidade/documentação: [WebKit — Web Push em apps de Tela de Início](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), [MDN — PushManager.subscribe](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe).

## Produção preservada

Frontend Production confirmado READY no merge #111 `78cda8dc39b940a22de2b55619a22377220c59a3`; sem merge do #120 ou redeploy Production. O banco e a Edge compartilhados receberam somente as alterações Push acima autorizadas. Read-back financeiro: `initial_free`, zero vínculos/assinaturas Production, zero pagamentos Production, zero solicitações avulsas Production, oito eventos financeiros anteriores, duas solicitações Sandbox anteriores e zero janelas abertas. Nenhum dado financeiro, Secret ou HMAC alterado. Estado final Push: quatro inscrições (três anteriores e uma legítima deste Chrome), nenhuma duplicação de registro no ciclo de reativação. Nenhuma mensagem enviada nem teste físico inventado.

## Convite em Conversas e por entrada — 30/11/2026

A lista `/mensagens` passou a ser elegível para os convites existentes. No iPhone fora do modo instalado, a instalação continua tendo prioridade; no PWA instalado, aparece somente o convite Push se o vínculo ainda não estiver confirmado. O chat individual, os formulários, os modais e o teclado continuam protegidos contra sobreposição.

Conforme a nova preferência do responsável, o fechamento do convite Push vale apenas para a entrada atual. A próxima abertura/recarregamento, retorno do segundo plano ou restauração por BFCache permite novo convite após 2,5 segundos. Foco, retorno da rede e troca de rota não cancelam uma dispensa na mesma entrada. As preferências antigas de adiamento por sete dias/opt-out não impedem esse lembrete em novas entradas; não são removidas nem alteradas. Isso não reativa inscrições nem pede permissão sozinho: registro e permissão continuam exigindo toque explícito. Quando o servidor confirma `enabled`, o convite não aparece.

Sem alteração de layout, backend, SQL, RLS, Edge, Secrets, mensagens ou financeiro. O recebimento físico no iPhone depende de validação pelo responsável; testes automatizados de instalação/foreground usam navegador simulado, sem alegar teste físico.
