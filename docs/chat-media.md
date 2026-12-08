# Fotos e mensagens de voz no Pereirão

A mídia está disponível em conversas já abertas, tanto no histórico de contas quanto no histórico profissional legado. A primeira mensagem na tela de abertura da conversa continua sendo texto. Fotos de até 10 MB são decodificadas com o pipeline existente, reexportadas em WebP a até 1600 px e recebem miniaturas de até 320 px. A reexportação elimina EXIF. O compositor tem prévia, seleção por galeria ou câmera, legenda e cancelamento. A gravação oferece toque ou pressionar e deslizar para a esquerda para cancelar ou para cima para bloquear. Gravações sempre passam pela prévia.

O navegador prefere gravar AAC/MP4 e testa o formato por MediaRecorder. O validador lê a duração no cabeçalho ou nos fragmentos do MP4, mantendo AAC nativo quando possível. Se o navegador não gerar AAC válido, o cliente tenta decodificar a gravação e enviar WAV PCM mono de 8 kHz. O limite é de cinco minutos e 5 MiB. A disponibilidade do AAC e a conversão fallback dependem do navegador.

## Privacidade e integridade

- Lotes privados associam participante, conversa, pedido, anexos e mensagem final. São permitidos até 30 lotes e 150 MiB reservados por usuário a cada 24 horas, com até três lotes pendentes simultaneamente. O envio respeita também as verificações e os limites do chat existente.
- O bucket `chat-attachments` é privado. Políticas restritivas bloqueiam chamadas diretas de clientes, inclusive diante de políticas permissivas de outros buckets. A Edge Function consulta autorização com a sessão do usuário antes de usar a credencial de servidor.
- A Edge Function limita a leitura do corpo, confere tamanho reservado, MIME, estrutura binária, dimensões de WebP e formato/duração dos contêineres de áudio. Caminhos e extensões são gerados no banco. Arquivos são gravados sem sobrescrita.
- O banco verifica a presença e os metadados de todos os objetos antes de associar o lote à mensagem. A transação reaproveita o envio e o evento Realtime existentes. O mesmo identificador de lote retorna a mensagem original em uma retentativa.
- A Edge Function assina arquivos disponíveis a participantes por 120 segundos. A renovação requer autorização novamente. Uma URL já emitida funciona como credencial temporária até expirar. As mídias não são adicionadas ao cache do service worker.
- A limpeza identifica lotes cancelados ou expirados com uma margem de 15 minutos e mídias de mensagens que deixaram de existir. Use `node scripts/cleanup-chat-uploads.mjs` para conferir a quantidade. Em ambiente autorizado, execute com `--apply` via infraestrutura segura com `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`. A exclusão usa a API do Storage e o banco confirma que os objetos sumiram antes de marcar a limpeza.

## Capacidade

Estimativa por 1.000 fotos com original de 200–500 KB e miniatura de 20–60 KB. Cerca de 220–560 MB em Storage, 20–60 MB de egress para uma carga das miniaturas e mais 200–500 MB se todos os originais forem abertos uma vez. Os tamanhos de WebP variam por conteúdo. Mil minutos de voz ocupam aproximadamente 240 MB em AAC a 32 kb/s ou 960 MB em WAV. Um download de cada mensagem repete aproximadamente o volume correspondente em egress. Reabertura, retentativas e leitura parcial do áudio mudam o consumo real.

## Publicação após aprovação

Em homologação, use contas e credenciais exclusivas. A migração contém o destino oficial de push e o cliente de produção restringe a origem do Supabase. Para uma homologação com serviços reais, configure o build e o destino de push para o projeto de teste antes de habilitar segredos, inscrições ou envio. Os testes PostgreSQL substituem os webhooks por uma fila descartável local.

### Ordem da publicação

Na auditoria, as 58 migrações aplicadas coincidiram com o repositório após alinhar o nome local de `show_portfolio_in_recent_feed` à versão `20261206162602` registrada no Supabase. O SQL era idêntico byte a byte. A única versão a aplicar é a do chat.

1. Após autorização, confirmar o SHA aprovado, a base atual e a única migração pendente. No plano Free, obter um backup lógico em armazenamento privado e verificar o arquivo e o procedimento de restauração em ambiente isolado. Registrar separadamente o plano de recuperação dos objetos do Storage. Preservar a definição vigente de `private.queue_message_push` e o bundle de `message-push` v42, que corresponde aos três arquivos da `main` de referência `10c5425`. O deploy Vercel `dpl_EaZ8cWsZHZnMrvgo5ho1pVsaD7C6` serve esse SHA no domínio oficial e é elegível para rollback. Revalidar esses alvos imediatamente antes de executar.
2. Aplicar exclusivamente `20261208021947_chat_attachments.sql` no Supabase oficial. Confirmar registro da versão e modo `off`. A migração é transacional e aborta se um lock demorar mais de cinco segundos.
3. Implantar `chat-media` com verificação de JWT habilitada.
4. Atualizar `message-push` mantendo `verify_jwt=false` e a validação do segredo do webhook já existente. Conferir o fluxo atual de texto e push com as contas autorizadas.
5. Configurar `pilot` com dois IDs de teste. Usar uma conversa direta entre as duas contas e o preview do SHA aprovado que aponte para o Supabase oficial. Provar também que uma conta fora do piloto pode continuar enviando texto.
6. Confirmar bucket privado, bloqueio de acesso direto e de assinatura por não participantes e que uma conversa mista permanece só com texto.
7. Enviar foto e áudio entre as contas de teste. Validar recebimento por Realtime, não lidas, entrega e abertura do push, expiração e renovação após 120 s, retentativa e contagem de órfãos em modo de conferência. Interromper a publicação se qualquer verificação falhar.
8. Fazer merge do PR #191 somente com checks satisfatórios e backend aprovado.
9. Acompanhar o deploy Git da `main` na Vercel, conferir SHA e domínio e manter o piloto.
10. Repetir o teste com as contas autorizadas no app publicado. Liberar `all` apenas após a decisão de ampliar o piloto.

### Controle e reversão

O modo fica em `private.chat_media_rollout` e só é alterável por operador autorizado no banco. `off` é o padrão. `pilot` exige os dois membros da conversa direta na lista `pilot_users`; conversas profissionais legadas permanecem em texto durante o piloto. `all` aplica a mídia a todas as conversas elegíveis.

Para conter um incidente, executar `update private.chat_media_rollout set mode='off' where singleton;`. Isso impede novos uploads, publicações e assinaturas, e oculta os anexos nas próximas leituras. URLs já emitidas expiram em até 120 segundos e dados já baixados permanecem no dispositivo que os recebeu. As mensagens de texto e os dados persistidos são preservados. Se o problema for o cliente, reverter a Vercel ao deploy de referência. Se afetar push, republicar o bundle v42 preservado e, se necessário, restaurar a definição anterior da fila. Manter a migração aditiva e os objetos durante a recuperação.

### Limpeza periódica

O workflow `Limpeza de mídia órfã do chat` roda somente na `main`. A execução manual começa em modo de conferência e apenas conta lotes. Após aprovar a limpeza, restringir o ambiente GitHub `chat-media-maintenance` à `main`, cadastrar `PEREIRAO_CHAT_CLEANUP_SERVICE_ROLE_KEY` como segredo desse ambiente e verificar a primeira execução manual. Essa credencial tem privilégios amplos no Supabase e deve ficar disponível apenas ao job protegido. Ativar a agenda diária (06h17 UTC) definindo `PEREIRAO_CHAT_CLEANUP_ENABLED=true` somente após a validação. Para pausar, remover a variável ou definir `false`. O job não roda em PRs, é serializado e processa até 100 lotes elegíveis por execução. A elegibilidade continua sendo calculada pelo banco e a exclusão passa pela API de Storage.
