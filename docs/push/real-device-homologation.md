# PR #120 — registro de homologação em aparelhos reais

Origem exclusiva e estável: `https://pereirao-git-feat-contextual-p-ad698a-77badblock-5101s-projects.vercel.app`. Produção `https://pereirao.vercel.app` e o PWA oficial são outra origem; não extrapolar permissões, inscrições ou resultados entre elas.

## Preparação confirmada

- Código inicial `64ff8104432c36ffe3c051aed1342fd2557a2cca`; Preview READY e CI verify/sql-rls aprovados.
- Edge message-push ACTIVE v41; autenticação própria/JWT e Secrets preservados. VAPID existente reutilizado; nenhum segredo impresso ou alterado.
- Worker e version.json servidos autenticadamente pela Vercel: build `842b89b6757cfb5e57c8`; protocolo 2 presente no arquivo servido. Manifest id `/`, escopo `/`, start_url `/?source=pwa`, display standalone, todos relativos à origem de teste. Proteção Vercel mantida.
- RPCs ready/control authenticated, anon sem EXECUTE; tabela privada com RLS. Nenhuma migração ou deploy de Edge repetido.

## Quatro inscrições anteriores, sem endpoints

| Rótulo local de auditoria | Provedor | Estado inicial |
| --- | --- | --- |
| L1 | Apple | Legada, sem sessão/ativação |
| L2 | FCM | Legada, sem sessão/ativação |
| L3 | Apple | Legada, sem sessão/ativação |
| L4 | FCM | Legada, sem sessão/ativação |

O provedor não identifica sozinho aparelho, navegador ou origem. Não se inferiu qual iPhone/Android/hostname corresponde a cada inscrição. Nenhuma foi apagada. O SQL mantém compatibilidade com legados, portanto alertas genéricos ainda podem ser enviados depois de logout de cliente antigo. A Edge v41 não encaminha nome ou texto privado ao provedor, mas isso não torna seguro o vínculo legado. O cliente e o worker precisam ser atualizados e a ativação, confirmada por conta/sessão; não há migração automática de consentimento entre origens.

## Registro real nesta rodada

- Conta A: o titular entrou pessoalmente no Chrome e a identidade foi conferida na própria página Dados da conta, sem editar ou salvar perfil. Contatos, UUIDs, JWTs e endpoints não são publicados neste relatório.
- Página Notificações ofereceu ativação após RPC autenticada e handshake de protocolo 2; nenhum pedido de permissão ao carregar.
- Clique Ativar abriu o prompt nativo da origem de teste; após permissão, a tela confirmou ativação.
- Read-back remoto: contagem 4 → 5, quatro legadas preservadas, uma nova inscrição com binding e sessão ativa do usuário correto. Nenhuma inscrição fictícia.
- Recarregar e abrir uma segunda aba da mesma origem mantiveram “Notificações ativadas neste dispositivo”; não houve nova inscrição na abertura da aba.
- Evidência: `docs/screenshots/push-protocol2/desktop-A-enabled.jpg`.
- Recebimento de mensagem, aceitação pelo provedor e clique **ainda não comprovados**. Ativação não equivale a entrega.

## iPhone — execução pelo responsável

1. No Safari, abrir a origem de teste acima. Completar a proteção Vercel com a conta legítima quando solicitada; não gerar link de bypass nem tornar Preview público.
2. Compartilhar → Adicionar à Tela de Início, nome **PEREIRÃO TESTE**; se aparecer Abrir como App da Web, mantê-lo ativado. Não apagar ou alterar o ícone de produção.
3. Abrir o ícone TESTE e entrar com a mesma Conta A do Chrome. Fazer login dentro do PWA se solicitado; sessão no Safari não é prova de sessão no app instalado.
4. Conta → Opções da conta → Configurações → Notificações → Ativar notificações → Permitir. Informar o texto real exibido. Conferir Apple/binding/sessão no banco sem expor endpoints.
5. Depois de confirmar a inscrição, testar mensagens consentidas com B, uma por cenário: aberto, segundo plano, fechado; observar a notificação do sistema, privacidade e clique. Não considerar HTTP 200 como recebimento.
6. Conferir logout, outra conta no mesmo aparelho, reativação e preservação do segundo dispositivo. Separar contenção offline de retirada confirmada no servidor.

Referência: [WebKit — Web Push e apps de Tela de Início](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/). Não se declarou resultado físico do iPhone apenas pela documentação ou por emulação.

## Estado dos cenários

| Cenário | Estado |
| --- | --- |
| Chrome A, permissão por clique e vínculo real | Aprovado nesta rodada |
| Persistência após recarregar e segunda aba | Aprovado nesta rodada |
| Logout online, retirada no servidor e propagação para outra aba | Pendente |
| Logout com rede indisponível | Pendente |
| Outra conta no mesmo Chrome | Pendente |
| Segundo aparelho de A preservado | Pendente |
| Envio aceito pelo serviço Push | Pendente |
| Recebimento observado aberto/segundo plano/fechado | Pendente |
| Clique correto, privacidade e ausência de duplicações | Pendente |
| iPhone PWA do Preview | Participante relata texto de ativação e uso do ícone TESTE; vínculo Apple/protocolo 2 ainda não confirmado no servidor |
| Android | Disponibilidade ainda não informada; sem teste declarado |

Sem merge; manter rascunho até as comprovações essenciais. Nenhuma alteração de Production, gratuidade, Asaas, HMAC, cobrança ou dados de negócios. Os testes de código/SQL e CI do commit continuam aprovados; sem alteração funcional nesta rodada até este registro.


## Retorno do responsável e conferência posterior

O responsável informou que o teste deu certo e que usou o ícone PEREIRÃO TESTE do Preview. Isso fica registrado como relato do participante, sem presumir quais cenários foram concluídos.

A conferência posterior encontrou cinco registros: quatro legados e somente o vínculo FCM criado no Chrome, agora sem sessão ativa. Nenhum vínculo Apple com sessão/ativação do protocolo 2 foi encontrado. O destinatário A tem dois vínculos legados e um vínculo novo inativo; message_push_targets retorna apenas os dois legados, confirmando que o vínculo novo com sessão encerrada é excluído dos destinos, sem consultar/expor endpoints.

Nos logs disponíveis, ready/control do novo protocolo tiveram chamadas desktop 200; não foram encontradas chamadas identificadas como iOS. Classificação por user-agent é indício, não prova física. Solicitado apenas o texto exato da tela de notificações e se houve logout/desativação após o teste. Não se atribui ainda a divergência a um defeito ou à origem sem evidência adicional.

Inscrição/recebimento físico do iPhone seguem **não confirmados pelo backend**. Não fazer merge nem declarar homologação final com base somente no relato genérico.


O participante confirmou posteriormente que a tela permaneceu em “Notificações ativadas neste dispositivo”. A leitura remota de 2026-11-30T04:35:23Z continuou com cinco inscrições, quatro legadas e nenhuma Apple vinculada. O relógio do banco coincide com o relógio da execução; não se tratou essa diferença como atraso comprovado de replicação. O registro FCM vinculado tem sessão ausente em auth.sessions (não foi expiração not_after), e é excluído dos destinos.

Solicitada ao responsável a transição manual Desativar → Ativar somente no ícone TESTE para observar a gravação e os logs correspondentes. Essa transição ainda não foi confirmada nesta atualização. A origem instalada e o estado efetivo do app precisam ser corroborados; nome do ícone, relato de tela e ausência de registro não bastam para atribuir causa nem para aprovar o teste. Nenhum defeito novo foi declarado ou corrigido por hipótese.

## Correção da desativação no PEREIRÃO TESTE — 30/11/2026

O contrato SQL foi conferido no código e no Supabase: `message_push_device_control` retorna a existência **após** a operação. `false` em `remove` é sucesso/ausência; `true` é remoção não confirmada. A condição não foi invertida.

Defeitos reproduzidos no cliente: uma inscrição legada sem metadados IndexedDB era rejeitada antes de chegar à remoção; a ação aguardava `unsubscribe()` nativo sem limite, mesmo depois da confirmação no servidor. A interface também conservava o rótulo ativado enquanto refazia a consulta. Essas falhas são comprovadas em testes isolados; ainda não comprovam qual caminho ocorreu no iPhone do participante.

A desativação bloqueia primeiro o registro compartilhado com o service worker, fecha avisos existentes quando a API responde, remove somente o endpoint da conta/sessão atual e confirma sua ausência no servidor. A RPC compatível permite remover a inscrição legada desse endpoint sem apagar outros dispositivos. Rede indisponível, resposta `true`, vínculo divergente ou armazenamento indisponível não geram sucesso falso. Não há `unsubscribe()` nativo na desativação manual: a inscrição do navegador pode ser reutilizada com novo vínculo na reativação explícita, sem novo prompt; o bloqueio local e a ausência no servidor impedem exibição privada. O logout mantém seu procedimento próprio.

IndexedDB, fila do lock e consultas possuem limites; um timeout não libera um lock já adquirido enquanto há operação ativa. A UI impede ações simultâneas, revalida no retorno, a cada minuto visível e nos sinais entre abas. Durante a consulta mostra “Verificando”, sem manter “ativadas” como confirmação atual. A tela inclui o diagnóstico de versão já existente para identificar origem/build sem mostrar credenciais ou endpoints.

Consulta remota de leitura: cinco inscrições preservadas, quatro legadas, zero Apple com sessão/protocolo 2. Nenhuma migração ou alteração de Edge/Secrets necessária nesta correção. Nenhum envio de mensagem realizado. O teste físico continua pendente; PR permanece em rascunho.

Reteste mínimo: salve formulários; no ícone **PEREIRÃO TESTE**, use a atualização disponível e reabra. Em Conta → Configurações → Notificações, confira a versão em “Versão e atualização”, toque “Verificar novamente”, depois “Desativar neste dispositivo”. Deve aparecer “Ativar notificações”; reabra para verificar persistência e então ative novamente. Não remova o PWA, não limpe armazenamento e não use o ícone de produção. Após a reativação, conferir no servidor o novo vínculo Apple antes de homologar entrega física.

Validação local da correção: 1.217 testes em 100 arquivos aprovados com `npm test -- --maxWorkers=2`; typecheck e build aprovados (somente avisos preexistentes de imports dinâmicos); SQL/RLS aprovado em PostgreSQL local, incluindo repetição de remoção e isolamento por sessão/dispositivo. Sem script de lint configurado. Na execução de concorrência padrão, testes preexistentes de equipe/endereço apresentaram falhas intermitentes e passaram no rerun; nenhum arquivo desse módulo foi modificado.
