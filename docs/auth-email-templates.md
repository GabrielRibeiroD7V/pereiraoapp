# E-mails de autenticação do PEREIRÃO

Os arquivos HTML são independentes, prontos para copiar no painel. Usam o PNG original do aplicativo por HTTPS e variáveis de autenticação fornecidas pelo Supabase. O GitHub e a Vercel não aplicam estes templates ao Supabase Auth.

| Template do Supabase | Assunto | HTML |
| --- | --- | --- |
| **Confirm sign up** | Ative sua conta no Pereirão | [confirmation.html](../supabase/templates/confirmation.html) |
| **Reset password** | Redefina sua senha \| PEREIRÃO | [recovery.html](../supabase/templates/recovery.html) |

## Remetente e SMTP

No [painel SMTP do projeto](https://supabase.com/dashboard/project/yazdjiwaksamizrbqewq/auth/smtp), confirme primeiro se **Custom SMTP** já está ativo e qual provedor está em uso. O conector usado nesta revisão não expôs essa configuração e o painel exigiu login. A consulta ao DNS público não encontrou TXT para DMARC ou para o seletor usual do Resend, nem TXT/MX no Return-Path padrão `send`. Isso não confirma ausência de SMTP próprio ou de outro provedor.

- Se já houver provedor próprio, mantenha-o e confirme nele que `pereirao.app.br` está verificado e autorizado para o remetente.
- Se não houver, use **Resend** como opção de SMTP transacional. Adicione `pereirao.app.br` em **Domains** e publique o conjunto exato de registros apresentado pelo provedor. Aguarde o estado **Verified**.
- No Supabase, configure o nome **PEREIRÃO** e o remetente `nao-responda@pereirao.app.br`. Para Resend via SMTP, use host `smtp.resend.com`, porta `587` (STARTTLS), usuário `resend` e uma chave de envio fornecida pelo provedor como senha, inserida diretamente no painel. Desative o rastreamento de cliques para preservar os links de autenticação.

### DNS para Resend

| Finalidade | O que publicar |
| --- | --- |
| DKIM | Registro fornecido na seção **Domain Verification**, geralmente TXT em `resend._domainkey.pereirao.app.br`. Use o nome, tipo e valor exatos exibidos. |
| SPF e retorno de entrega | Registros em **Enable Sending**. Para o formato TXT/MX, publique TXT (SPF) e MX (retorno de entrega) no subdomínio `send.pereirao.app.br` ou no Return-Path escolhido. Se o painel mostrar dois CNAMEs, publique ambos nos nomes fornecidos. Preserve os registros de recebimento do domínio principal e mantenha um único SPF por nome DNS. |
| DMARC | Recomendado em `_dmarc.pereirao.app.br` como TXT. Se já houver política, preserve-a. Em uma configuração nova, comece pelo monitoramento (`p=none`), com endereço de relatórios existente se configurado, e revise a política após confirmar o alinhamento. |

Referências: [SMTP do Resend](https://resend.com/docs/send-with-smtp), [verificação de domínio](https://resend.com/docs/dashboard/domains/introduction), [Return-Path](https://resend.com/docs/dashboard/domains/custom-return-path) e [DMARC](https://resend.com/docs/dashboard/domains/dmarc).

## Ativação no painel

1. Preserve a confirmação de e-mail obrigatória. Confirme que a **Site URL** é `https://app.pereirao.app.br` e que **Redirect URLs** inclui as entradas exatas abaixo. Preserve outros destinos já autorizados.

   - `https://app.pereirao.app.br/auth/retorno`
   - `https://app.pereirao.app.br/auth/retorno?flow=recovery`

2. Em **Authentication → Emails**, copie o assunto e o HTML de cada template. Na confirmação de cadastro, preserve `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email` no botão e no link alternativo. O app confirma e abre a sessão no navegador que recebeu o link, usando Conta como destino padrão. Para recuperação, publique primeiro a versão do app que reconhece `#token_hash=…&type=recovery`. Depois, aplique `supabase/templates/recovery.html` em **Reset password**. Confira que o e-mail renderiza a rota `/auth/retorno?flow=recovery` no domínio do app e preserva o fragmento. O botão da página verifica o token apenas quando a pessoa confirma. Links antigos com `ConfirmationURL` continuam seguindo o PKCE e exigem o navegador de origem.
3. Use contas de homologação para receber os dois e-mails em Gmail, Outlook e Apple Mail, incluindo celular. Confira nome, endereço, assunto, logo, legibilidade com imagens bloqueadas e botão. Confirme que o cadastro volta à etapa esperada e preserva o progresso já salvo. Na recuperação, confirme a abertura da tela de nova senha e o acesso com a senha atualizada. Confira SPF, DKIM e DMARC nos cabeçalhos sem registrar links de ação ou códigos.
4. Use uma conta exclusiva de homologação para testar no Safari, Chrome, PWA e navegador do e-mail. Solicite a recuperação em um navegador e abra em outro. Uma visita à página, sem clicar em **Continuar para redefinir senha**, deve preservar o token. Depois da troca, confirme que a nova senha funciona e que a anterior é rejeitada. Teste novamente com link usado, expirado e com segundo pedido após o intervalo configurado. O Supabase pode retornar o mesmo código `otp_expired` para essas falhas. A autorização da tela de nova senha dura até 15 minutos na página aberta e é perdida ao fechar ou recarregar o app. Nesse caso, o app oferece um novo pedido.
5. Para investigar entrega, confronte os eventos de recuperação e a fila do SMTP por horário, sem copiar links, tokens ou senhas. Confirme o intervalo mínimo, validade dos tokens e ausência de reescrita por rastreamento de cliques. O agrupamento pelo cliente de e-mail pode reunir mensagens com o mesmo assunto. O texto da confirmação do pedido não afirma que o e-mail foi entregue. Para voltar ao fluxo anterior, restaure o HTML anterior no painel, ciente de que volta a depender do mesmo navegador.

Referências: [SMTP do Supabase](https://supabase.com/docs/guides/auth/auth-smtp), [templates e pré-acesso de links](https://supabase.com/docs/guides/auth/auth-email-templates) e [redirects de autenticação](https://supabase.com/docs/guides/auth/redirect-urls).
