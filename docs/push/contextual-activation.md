# Ativação contextual de notificações Push

Base main `78cda8dc39b940a22de2b55619a22377220c59a3` (#87, #111, #112). Branch `feat/contextual-push-activation`.

## Infraestrutura reutilizada e auditoria em leitura

PwaController/PwaProvider e banner de instalação aprovado; SW `/sw.js`; PushManager/Notification; RPC de chave pública; tabela privada message_push_subscriptions; operações de registro/remoção existentes; fila transacional/realtime; Edge message-push e seu filtro de destinos de Push; limpeza de endpoints 404/410. Nenhuma nova biblioteca, chave, serviço financeiro ou tabela.

Supabase correto `yazdjiwaksamizrbqewq`: três inscrições preexistentes, RLS ativo, tabela sem leitura direta por anon/authenticated. Vault contém os três nomes de configuração VAPID pública/privada e segredo do webhook; nenhum valor foi impresso. RPC de chave pública acessível só a authenticated; configuração privada, destinos e remoção de endpoints expirados restritos a service_role. Fila SQL já ignora o próprio remetente e envia para os participantes corretos. Não foram enviadas mensagens, requisições de teste Push ou inscrições fictícias ao projeto remoto.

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

## Migração proposta — NÃO aplicada

`supabase/migrations/20261130031355_message_push_confirmation.sql`

SHA-256 `4015af995a7cc8a3e43faa5d204438f9ef17d048d4fb911866b7bff301c78844`.

Necessidade: o cliente anterior verificava somente getSubscription; isso não prova persistência, vínculo com a conta atual nem igualdade das chaves. A tabela é privada, então não se amplia SELECT de endpoints/chaves para resolver isso.

Uma única RPC `message_push_subscription_control`: valida auth.uid, expected_user e conta habilitada; retorna somente booleano. Check compara inscrição própria e, quando fornecidas, as chaves atuais; save/remove reutilizam as funções existentes. O expected_user impede que uma troca de conta durante um await atribua silenciosamente a inscrição à nova sessão. Registro continua idempotente por endpoint. Conta diferente não consegue consultar a inscrição de outra ou removê-la; ativação explícita pode vincular o endpoint do dispositivo à conta que está usando-o, conforme a operação já existente.

SECURITY DEFINER com search_path vazio, EXECUTE somente authenticated, sem novos grants na tabela, backfill, alteração de negócios, mensagens, contratos ou assinaturas. Clientes antigos continuam usando as RPCs existentes. Migração atômica com lock_timeout de cinco segundos.

Preflight remoto somente em leitura: 36 migrações existentes reconhecidas, RPC nova ausente, nenhuma colisão. Dry-run com projeto explícito e skip-vault listou exclusivamente este arquivo. SQL/RLS local passou. A aplicação remota depende de revisão/autorização controlada; não foi executada. Não integrar frontend antes de validar a RPC remotamente.

## Privacidade e clique

Edge e SW propostos mostram “PEREIRÃO” e aviso genérico de nova mensagem, sem nome/texto privado na tela bloqueada. Edge não transmite esses campos ao serviço Push. Helper rejeita destino inválido e envio ao próprio remetente; filtro egress anterior preservado. Worker também oculta conteúdo de payloads legados e só abre caminhos de conversa UUID da própria origem. Clique foca conversa já aberta sem apagar resposta em edição; se houver formulário privado, abre outra janela. Nada muda na persistência/envio das mensagens ou na contagem real de não lidas.

A Edge modificada NÃO foi implantada nesta rodada. Assim, a proteção adicional de privacidade proposta ainda não é uma alegação sobre a versão pública atual. Não são alterados VAPID, Secrets ou webhook financeiro.

## Verificações executadas

- 1.178 testes unitários/integração, em 98 arquivos: permissões, consentimento/gesto, inscrição sem persistência, falha/retry, identidade, ausência de autorização anônima, retorno/login, prioridade dos banners, adiamento/expiração, opt-out, mensagens, autenticação, PWA e privacidade/clique do SW.
- Typecheck, build e snapshot inicial de migrações aprovados. Sem script lint disponível. Avisos preexistentes de chunking no build não impedem compilação.
- PostgreSQL 17 descartável: isolamento, anon negado, expected_user divergente, chaves desatualizadas, idempotência, remoção própria, falta de SELECT privado e manutenção de initial_free.
- Layout real renderizado com dados e permissões simulados em 320/360/393/430/768/1024/1440 px: scrollWidth igual à largura, banner inteiramente dentro da tela e 14 px acima da navegação. Capturas/medidas: `docs/screenshots/push-activation/`.
- Fixture local identificada (`node scripts/push-preview.mjs`) não solicita autorização nativa, registra endpoint ou envia Push. Ativar/reabrir/configurações e prioridade iPhone foram conferidos nela. Não equivalem a iPhone/Android físicos.

## Pendências e sequência segura

1. Revisar o SQL/hash e repetir o dry-run exclusivo. Aplicar somente a migração após aprovação; conferir RPC/grants, sem inventar inscrições ou publicar conteúdo.
2. Validar a RPC por sessão legítima num fluxo consentido; confirmar que inscrição só é salva para a conta atual e que enabled depende do read-back. Não expor endpoint/chaves nas evidências.
3. Após revisão dos testes, implantar exclusivamente message-push com o helper payload e destination existentes; não alterar VAPID/segredos ou outras funções. O payload genérico é compatível com workers antigos. Não criar outro projeto/ambiente financeiro.
4. Usar o Preview protegido, sem retirar a proteção. No iPhone real, abrir pelo ícone PWA (iOS 16.4+); comprovar convite, prompt por toque, inscrição confirmada e ocultação após recarga. Android/desktop: testar recursos realmente disponíveis, não só user-agent emulado. Usar duas contas legítimas e consentidas para mensagens.
5. Registrar separadamente: app aberto, segundo plano/fechado, banner do sistema, destinatário, clique/conversa, ausência de duplicação, unread real, opt-out, permissão negada e revogação. Nenhum recebimento em segundo plano foi testado ou declarado nesta rodada.
6. Só integrar após as verificações e a homologação física necessárias; manter PR aberto enquanto pendentes. Depois confirmar Production READY e versão HTML/SW, preservando formulários/cache/sessões.

Compatibilidade/documentação: [WebKit — Web Push em apps de Tela de Início](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), [MDN — PushManager.subscribe](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe).

## Produção preservada

Produção continua no merge #111 `78cda8d`. Sem merge/deploy Production deste recurso; sem aplicação de SQL ou deploy Edge. Permanecem três inscrições existentes, initial_free, zero assinaturas/pagamentos Production e janelas financeiras fechadas. Nenhum dado financeiro, Secret ou HMAC foi alterado. Nenhuma mensagem fictícia ou teste físico inventado.
