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

Após aprovação da homologação e autorização para produção:

1. Aplicar a migração `20261208021947_chat_attachments.sql` no projeto oficial.
2. Implantar `chat-media` com a verificação de JWT do usuário habilitada.
3. Atualizar `message-push` preservando a configuração de autenticação pelo segredo do webhook.
4. Confirmar bucket privado, permissões, upload, URLs assinadas, Realtime e entrega de push com contas autorizadas. Rodar a limpeza em modo de conferência e programá-la em infraestrutura segura.
5. Fazer o merge do PR #191.
6. Acompanhar o deploy de produção na Vercel e confirmar o commit publicado.
7. Repetir os testes com as contas autorizadas no app publicado, inclusive áudio, câmera e PWA. Em incidente no cliente, voltar ao build anterior e manter a migração aditiva até avaliar a mídia já enviada.
