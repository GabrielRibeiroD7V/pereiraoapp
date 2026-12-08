# Fotos e mensagens de voz no Pereirão

A mídia está disponível em conversas já abertas, tanto no histórico de contas quanto no histórico profissional legado. A primeira mensagem na tela de abertura da conversa continua sendo texto. Fotos de até 10 MB são decodificadas com o pipeline existente, reexportadas em WebP a até 1600 px e recebem miniaturas de até 320 px. A reexportação elimina EXIF. O compositor tem prévia, seleção por galeria ou câmera, legenda e cancelamento. A gravação oferece toque ou pressionar e deslizar para a esquerda para cancelar ou para cima para bloquear. Gravações sempre passam pela prévia.

O navegador tenta gravar AAC/MP4 e testa o formato por MediaRecorder. Quando o contêiner gravado não passa na validação AAC, o cliente tenta decodificá-lo e enviar WAV PCM mono de 8 kHz. O limite é de cinco minutos e 5 MiB. O WAV evita depender de WebM/Opus para reprodução no destinatário. O perfil AAC e a conversão fallback ainda precisam da matriz de testes de dispositivos.

## Privacidade e integridade

- Lotes privados associam participante, conversa, pedido, anexos e mensagem final. São permitidos até 30 lotes por usuário a cada 24 horas e três pendentes. O envio respeita também as verificações e os limites do chat existente.
- O bucket `chat-attachments` é privado. Políticas restritivas bloqueiam chamadas diretas de clientes, inclusive diante de políticas permissivas de outros buckets. A Edge Function consulta autorização com a sessão do usuário antes de usar a credencial de servidor.
- A Edge Function limita a leitura do corpo, confere tamanho reservado, MIME, estrutura binária, dimensões de WebP e formato/duração dos contêineres de áudio. Caminhos e extensões são gerados no banco. Arquivos são gravados sem sobrescrita.
- O banco verifica a presença e os metadados de todos os objetos antes de associar o lote à mensagem. A transação reaproveita o envio e o evento Realtime existentes. O mesmo identificador de lote retorna a mensagem original em uma retentativa.
- A Edge Function assina arquivos disponíveis a participantes por 120 segundos. A renovação requer autorização novamente. Uma URL já emitida funciona como credencial temporária até expirar. As mídias não são adicionadas ao cache do service worker.
- A limpeza identifica lotes cancelados ou expirados com uma margem de 15 minutos e mídias de mensagens que deixaram de existir. Use `node scripts/cleanup-chat-uploads.mjs` para conferir a quantidade. Em ambiente autorizado, execute com `--apply` via infraestrutura segura com `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`. A exclusão usa a API do Storage e o banco confirma que os objetos sumiram antes de marcar a limpeza.

## Capacidade

Estimativa por 1.000 fotos com original de 200–500 KB e miniatura de 20–60 KB. Cerca de 220–560 MB em Storage, 20–60 MB de egress para uma carga das miniaturas e mais 200–500 MB se todos os originais forem abertos uma vez. Os tamanhos de WebP variam por conteúdo. Mil minutos de voz ocupam aproximadamente 240 MB em AAC a 32 kb/s ou 960 MB em WAV. Um download de cada mensagem repete aproximadamente o volume correspondente em egress. Reabertura, retentativas e leitura parcial do áudio mudam o consumo real.

## Publicação após aprovação

1. Em ambiente de homologação autorizado, aplicar a migração `20261208021947_chat_attachments.sql` e implantar `chat-media` e a atualização de `message-push`. Usar JWTs de teste e verificar upload, autorização, expiração, renovação, Realtime e push com duas contas.
2. Validar Safari/iPhone, Chrome/Android, os PWAs instalados e o envio cruzado. Testar a câmera física, HEIC e a perda de conexão. A demonstração local usa arquivos e contas de teste e não substitui essa matriz.
3. Após autorização, promover banco e funções e então publicar o build do app. Programar a limpeza em infraestrutura autorizada com a chave de serviço restrita ao servidor.
