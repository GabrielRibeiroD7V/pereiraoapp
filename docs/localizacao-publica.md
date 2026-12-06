# Local de atendimento público

O cadastro e a edição usam o endereço de atendimento de `business_locations`. Os dados cadastrais de `business_details` e as cidades atendidas seguem separados. Os campos de endereço permanecem opcionais. A divulgação requer atendimento em local fixo e consentimento explícito. Alterar o endereço na interface revoga a seleção de divulgação até nova confirmação. **Limpar endereço** esvazia os campos ao salvar.

A migration `20261206173929_professional_public_location.sql` modifica apenas a projeção do RPC de equipe e localização. O ramo público expõe apenas modalidades e consentimento efetivo, mais os campos autorizados de endereço quando o perfil está publicado. Preserva a leitura privada para gestores, a escrita versionada e auditada e os endereços que já receberam consentimento. Endereços privados existentes permanecem privados. Não há cópia de dados cadastrais, alteração de RLS ou recálculo de cidades.

O perfil público compartilha uma leitura de localização entre o cabeçalho e a aba **Sobre**. Só o modal aberto monta o iframe, com referência limitada à origem. O Service Worker já exclui requisições de outras origens. O endereço e **Como chegar** ficam disponíveis sem chave, offline ou quando o iframe falha. Erros que o Google exibe dentro do iframe são de outra origem e não podem ser inspecionados pelo app.

## Homologação e publicação

1. Conferir a migration pendente e obter autorização antes de aplicar no Supabase oficial. O frontend também funciona com o formato anterior do RPC.
2. Conferir o build de produção usando `VITE_MAPS_API_KEY` no projeto Vercel `pereirao`. A chave do Maps Embed é enviada ao navegador e depende das restrições de API e origem no Google Cloud. Usar somente os domínios autorizados para o teste real.
3. Com um perfil próprio de homologação, abrir **Localização**, conferir o destino do mapa e seguir **Como chegar**. Retirar a autorização, recarregar como visitante e verificar que o endereço e a ação desapareceram. Repetir com um perfil despublicado.
4. Conferir em Safari no iPhone e Chrome no Android, também no PWA instalado. Os testes em navegador local usam dados sintéticos e interceptam a requisição ao Google.

Para reverter o frontend, restaurar o deployment anterior. A migration é aditiva no contrato e pode permanecer ativa. Se precisar restaurar o contrato SQL anterior, criar uma migration que reinstale a definição de `private.team_location_read` da migration `20261127223630_business_team_location.sql`, sem alterar registros.

Referência de integração [Maps Embed API](https://developers.google.com/maps/documentation/embed/embedding-map).
