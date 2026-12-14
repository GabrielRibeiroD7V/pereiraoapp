export function authErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const messages: Record<string, string> = {
    invalid_credentials: 'E-mail ou senha incorretos.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    over_email_send_rate_limit: 'Aguarde alguns minutos antes de solicitar outro e-mail.',
    same_password: 'Escolha uma senha diferente da anterior.',
    otp_expired: 'Este link expirou, já foi usado ou foi substituído por outro. Solicite um novo e-mail.',
    invalid_recovery_link: 'Este link de recuperação é inválido. Solicite um novo e-mail.',
    recovery_session_missing: 'A sessão de recuperação não está disponível. Solicite um novo link.',
    reset_in_progress: 'Já há uma solicitação em andamento. Aguarde a resposta.',
    pkce_code_verifier_not_found: 'O link foi aberto em outro navegador. Volte ao navegador do cadastro ou entre com seu e-mail e senha se sua conta já estiver confirmada.',
    flow_state_not_found: 'Abra o link no mesmo navegador usado para iniciar a solicitação ou solicite um novo link.',
    flow_state_expired: 'Este link expirou. Solicite um novo e-mail.',
  };
  // Não expor payloads, tokens, mensagens SQL ou detalhes técnicos ao usuário.
  if (typeof error === 'object' && error !== null && 'status' in error && error.status === 429) {
    return messages[code] ?? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  }
  return messages[code] ?? 'Não foi possível concluir. Verifique sua conexão e tente novamente.';
}

export function recoveryErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  if (code === 'pkce_code_verifier_not_found' || code === 'flow_state_not_found') {
    return 'Este link antigo precisa ser aberto no navegador em que você pediu a recuperação. Se não puder voltar a ele, solicite um novo link.';
  }
  if (code === 'bad_code_verifier' || code === 'validation_failed') return authErrorMessage({ code: 'invalid_recovery_link' });
  return authErrorMessage(error);
}
