# PR #120 — isolamento de Push por sessão e dispositivo

## Estado e causa

Referência anterior `c986e137f20a3d370a986c3139399a169adb531d`. A inscrição persistia por usuário/endpoint; logout chamava signOut global sem remover a inscrição deste aparelho. O worker exibia qualquer Push recebido, inclusive já em trânsito após troca de conta. A confirmação por booleano anterior provava propriedade, mas não sessão ativa nem validade da ativação em trânsito.

Correção preparada na mesma branch `feat/contextual-push-activation`, sem merge. **Não está homologada em aparelhos nem implantada no backend remoto.** A Edge atual foi conferida ACTIVE v40, JWT/configuração anterior preservados. A prova real de Chrome da rodada anterior não é prova do novo isolamento.

## Comportamento implementado

- Antes de sair, bloqueia a ativação no IndexedDB específico de Push, compartilhado com worker/abas, e fecha notificações já exibidas desta origem. Não armazena JWT, chaves Push ou endpoint nesse estado.
- Enquanto a autenticação é válida, remove/check no servidor somente o endpoint e identificador de ativação desta sessão. Então tenta unsubscribe nativo, inclusive se a rede/RPC falhar.
- signOut usa `scope: local`: sai deste navegador e preserva sessões e Push de outros dispositivos. O SDK instalado limpa a sessão local antes da chamada remota nesse escopo. Não se chama código privado do SDK nem se altera seu armazenamento manualmente.
- Falha de rede permanece marcada como remoção não confirmada. A saída continua; há orientação explícita para revisar permissões/conexão, sem declarar desvinculação segura no servidor. Não é possível comprovar uma escrita remota durante ausência de rede.
- O worker só exibe notificações e atende cliques se a ativação persistida estiver ativa e se destinatário e identificador de ativação coincidirem. Um identificador novo invalida Push antigo em trânsito, inclusive após reativar a mesma conta.
- Web Locks serializam ativação, logout, display e clique na mesma origem. IndexedDB funciona também com o app fechado; não se depende de localStorage ou de mensagens para uma aba aberta. BroadcastChannel comunica somente atualização genérica de estado à orientação visual, sem credenciais.
- Autenticação perdida em outra aba, sessão encerrada e troca de identidade bloqueiam a ativação antiga e tentam unsubscribe. O carregamento inicial de Auth é respeitado: não se interpreta o null transitório como logout ao reabrir a página.
- A ativação exige RPC de disponibilidade e protocolo 2 do worker ativo. Worker anterior/sem Web Locks, backend sem migração ou capacidades ausentes não produzem falso enabled nem prompt automático; a tela apresenta indisponibilidade/atualização. Nenhuma ativação forçada do SW, limpeza de caches ou alteração do banner de instalação.
- Nova conta exige ativação explícita se necessário. Reutiliza subscription válida; não recria inscrições em massa. O backend define propriedade por auth.uid e sessão real, nunca por um identificador local fornecido como autoridade.

## SQL adicional proposto — NÃO aplicado

Arquivo: `supabase/migrations/20261130034713_message_push_session_isolation.sql`.

SHA-256: `1b09a26a5a1a87ed0234fe8c9cc06584df1fbfd5580f156ee119737e259d3596`.

Conteúdo integral está no arquivo para revisão antes de aplicação. A migração original `20261130031355_message_push_confirmation.sql` permanece intacta.

1. Acrescenta `session_id` e `binding_id` opcionais à tabela privada existente, com constraint de nulidade conjunta. Sem DELETE, backfill, nova tabela de subscriptions ou troca de chaves.
2. Helper privado confere `auth.jwt().session_id` contra `auth.sessions.id/user_id/not_after` e conta habilitada. Não usa user_metadata para autorizar.
3. RPCs `message_push_device_ready` e `message_push_device_control`: authenticated somente, SECURITY DEFINER justificado por tabela privada, search_path vazio, resultado booleano. Valida conta esperada, sessão, endpoint e ativação. Retirada atrasada não remove uma nova ativação nem inscrição de outro dispositivo.
4. Atualiza registro/remoção antigos para respeitar sessão ativa, mantendo assinaturas das funções. Novos registros ficam vinculados; destinos ligados a sessões revogadas ou not_after vencido são excluídos pelo backend.
5. `message_push_targets` continua service_role somente e retorna o identificador de ativação à Edge. Nenhum endpoint ou chave torna-se publicamente consultável.

**Compatibilidade e limite de rollout:** inscrições preexistentes sem sessão/ativação permanecem intactas e com compatibilidade de entrega legada. Não se inventam sessões para elas. Elas ainda dependem do comportamento legado até atualização/reativação consentida; não há alegação de que logout de cliente antigo passou a ser seguro por aplicar este SQL. O novo worker recusa payload legado sem identificador. A homologação deve verificar os aparelhos existentes e sua atualização antes de liberar publicação; não apagar nem desativar todas as inscrições para forçar aprovação.

Preflight remoto somente em leitura: projeto correto, colunas auth.sessions existentes e migração nova ausente. Dry-run da CLI com `--skip-vault --remote=yazdjiwaksamizrbqewq` apontou exclusivamente este arquivo. Não se reparou histórico, alterou migration anterior ou executou SQL remoto. A autorização anterior de aplicação era para a migração de confirmação, não para este SQL adicional.

## Testes e evidências

- Validação local: **1.198 testes / 99 arquivos**, typecheck e build aprovados. SQL/RLS completo em PostgreSQL 17 descartável aprovado. Hash do build local `02d9aae309c17c5ac969`. CI e Preview finais registrados no PR.
- Regressões novas: logout online, erro de rede, falha de unsubscribe, estado persistente, expiração por outra aba, limpeza antiga contra conta nova, reabertura na mesma sessão, escopo local do SDK, RPC ausente, worker antigo, payload legado, Push em trânsito e clique após logout.
- SQL: anon negado, conta esperada, sessão ativa, idempotência, dois aparelhos, retirada própria, reassociação a outra conta, logout atrasado, destinos privados negados, sessão revogada/JWT ainda existente e not_after vencido.
- Fixture anterior à migração verifica conservação de usuário, endpoint e chaves legados, sem copiar dados reais ao ambiente local. Testes não inserem inscrições, mensagens ou eventos remotos.
- fake-indexeddb é dependência exclusivamente de desenvolvimento para testar persistência e reinicialização do worker; não vai para o frontend.
- Não foram enviadas mensagens nesta rodada. Não houve teste físico iPhone/Android nem recebimento desktop do novo protocolo. HTTP 200 do provedor não equivale a recebimento.

## Sequência de implantação e homologação pendente

1. Revisar este SQL/hash e autorizar sua aplicação exclusiva. Repetir dry-run exclusivo, aplicar e executar read-back de funções, grants, constraints e contagens.
2. Implantar exclusivamente `message-push` com os arquivos do PR, preservando JWT, VAPID e Secrets. O payload continua genérico; passa a incluir destinatário e identificador de ativação internos para o worker, sem nome/texto privado.
3. Usar uma origem estável do Preview protegido; confirmar atualização consentida do worker para protocolo 2, sem descartar formulários. Permissões Push são por origem: o ícone Production e outro hostname de Preview não provam este teste.
4. Com duas contas legítimas identificadas e consentidas: conta A ativa e persiste; mensagem B→A é observada no aparelho; A sai, remoção/check no servidor são conferidos sem divulgar endpoints; nova mensagem B→A não deve notificar aquele aparelho. Confirmar que outro aparelho de A continua funcionando.
5. Entrar como B no mesmo aparelho, ativar/reassociar e testar A→B. Mensagem destinada a A não pode aparecer. Repetir com duas abas, sessão revogada e rede ausente; distinguir remoção confirmada de contenção local pendente.
6. iPhone PWA instalado e Android real: aberto/segundo plano/fechado, clique na conversa correta, conteúdo genérico, uma entrega por mensagem/dispositivo, unread, desativação/reativação e reabertura. Registrar conta destinatária, aparelho, horário e observação física; aceitação pelo serviço Push fica em campo separado.

**Bloqueado para merge:** aplicação/read-back do SQL adicional, deploy da Edge correspondente e homologação real do protocolo novo, incluindo clientes legados. Manter #120 em rascunho. A indisponibilidade segura do Preview antes da implantação não é homologação de entrega.

## Dados preservados

Auditoria remota em leitura: quatro inscrições Push (as três anteriores e a inscrição Chrome consentida da rodada anterior), initial_free, zero assinaturas/vínculos e pagamentos Production, duas solicitações Sandbox e oito eventos financeiros anteriores, zero janelas abertas. Nenhuma alteração em Asaas, HMAC, Secrets, mensagens, negócios ou gratuidade por prazo indeterminado. A Edge v40 não foi substituída nesta rodada.

Referência oficial: [Supabase — sessões](https://supabase.com/docs/guides/auth/sessions), [signOut](https://supabase.com/docs/reference/javascript/auth-signout). Expiração de access token não é automaticamente encerramento de uma sessão renovável; o filtro do servidor verifica revogação e not_after, não inventa expiração curta para Push com o app fechado.
