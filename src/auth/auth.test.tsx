import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAuthReturn, readAuthReturn, rememberAuthReturn } from './flowState';
import { App } from '../app/App';
import type { AuthGateway, AuthListener, AuthSession } from './types';
import { safeReturnPath } from './RequireAuth';
import { authErrorMessage } from './errors';
import { validPublicConfig } from '../lib/supabase';
import { callbackUrl, createAuthGateway } from './supabaseAuthGateway';
import { createClient } from '@supabase/supabase-js';
import type { Session } from '@supabase/supabase-js';
import type { Database } from '../lib/database.types';
import { createWorkFixtures, fixtureBusinessId } from '../test/workFixtures';
import type { ProfessionalRepository } from '../professional/types';

const session: AuthSession = { user: { id: 'test-user', email: 'test@example.invalid', displayName: 'Pessoa de teste' } };
beforeEach(() => localStorage.clear());
function mockGateway(initial: AuthSession | null = null) {
  let listener: AuthListener | null = null;
  let current = initial;
  let recovery = false;
  const emit = (value: AuthSession | null) => { current = value; listener?.(value); };
  const unsubscribe = vi.fn();
  const gateway: AuthGateway = {
    getSession: vi.fn(async () => current),
    subscribe: vi.fn((fn) => { listener = fn; return unsubscribe; }),
    signIn: vi.fn(async () => emit(session)),
    signUp: vi.fn(async () => ({ confirmationRequired: true })),
    requestReset: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    signOut: vi.fn(async () => emit(null)),
    completeCallback: vi.fn(async (_code, options) => { recovery = !!options?.recovery; emit(session); }),
    confirmRecovery: vi.fn(async () => { recovery = true; emit(session); }),
    hasRecoverySession: (value) => recovery && value?.user.id === session.user.id,
  };
  return { gateway, emit, unsubscribe };
}
function CurrentLocation() {
  const { pathname, search } = useLocation();
  return <div aria-label="URL de teste">{pathname}{search}</div>;
}
function open(path: string, gateway: AuthGateway | null, professionalRepository?: ProfessionalRepository) {
  return render(<MemoryRouter initialEntries={[path]}><App authGateway={gateway} professionalRepository={professionalRepository} /><CurrentLocation /></MemoryRouter>);
}
async function ready() { await waitFor(() => expect(screen.queryByText('Verificando sua sessão…')).not.toBeInTheDocument()); }
function credentials() {
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'test@example.invalid' } });
  fireEvent.change(screen.getByLabelText('Senha', { exact: true }), { target: { value: 'somente-teste-123' } });
}

describe('autenticação e rotas', () => {
  it.each(['/', '/buscar', '/conta'])('mantém %s público sem configuração ou sessão', (path) => {
    open(path, null);
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByLabelText('URL de teste')).toHaveTextContent(path);
  });

  it('impede envio sem configuração e permite voltar ao marketplace', async () => {
    open('/entrar', null);
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeDisabled();
    fireEvent.click(screen.getByRole('link', { name: 'Continuar sem entrar' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Encontre serviços perto de você' })).toBeInTheDocument();
  });

  it('aguarda restauração de sessão antes de redirecionar rota privada', async () => {
    const { gateway } = mockGateway();
    let resolve!: (value: AuthSession | null) => void;
    gateway.getSession = () => new Promise((done) => { resolve = done; });
    open('/conta/dados', gateway);
    expect(screen.getByRole('status')).toHaveTextContent('Verificando');
    expect(screen.queryByRole('heading', { name: 'Dados da conta' })).not.toBeInTheDocument();
    await act(async () => resolve(null));
    await screen.findByRole('heading', { level: 1, name: 'Entrar' });
    expect(screen.getByLabelText('URL de teste')).toHaveTextContent('/entrar?next=%2Fconta%2Fdados');
  });

  it('entra e retorna ao destino privado solicitado', async () => {
    const { gateway } = mockGateway();
    open('/entrar?next=%2Fconta%2Fdados', gateway);
    await ready(); credentials();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Dados da conta' })).toBeInTheDocument();
    expect(gateway.signIn).toHaveBeenCalledWith('test@example.invalid', 'somente-teste-123');
  });

  it('explica a intenção profissional ao visitante e abre o cadastro após entrar', async () => {
    const { gateway } = mockGateway();
    const { professional } = createWorkFixtures();
    professional.listMine = vi.fn(async () => []);
    const createDraft = vi.spyOn(professional, 'createDraft');
    open('/conta/profissional', gateway, professional);

    expect(await screen.findByText(/Entre ou crie uma conta para cadastrar seu negócio/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/criar-conta?next=%2Fconta%2Fprofissional');
    expect(professional.listMine).not.toHaveBeenCalled();
    credentials();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Anunciar meus serviços' })).toBeInTheDocument();
    expect(screen.getByLabelText('URL de teste')).toHaveTextContent('/conta/profissional/cadastro');
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('preserva a intenção entre a criação da conta e a confirmação por e-mail', async () => {
    const { gateway } = mockGateway();
    const { professional } = createWorkFixtures();
    professional.listMine = async () => [];
    vi.mocked(gateway.signUp).mockImplementation(async (_email, _password, _name, next) => {
      rememberAuthReturn(next);
      return { confirmationRequired: true };
    });
    const signup = open('/conta/profissional', gateway, professional);
    fireEvent.click(await screen.findByRole('link', { name: 'Criar conta' }));
    expect(await screen.findByText('Crie sua conta para continuar com o cadastro do seu negócio.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Já tenho conta. Entrar' })).toHaveAttribute('href', '/entrar?next=%2Fconta%2Fprofissional');
    credentials();
    fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Pessoa de teste' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Confirme seu e-mail')).toBeInTheDocument();
    expect(readAuthReturn()).toBe('/conta/profissional');

    // The callback is a new navigation in the browser that initiated signup.
    signup.unmount();
    open('/auth/retorno?code=confirmed', gateway, professional);
    expect(await screen.findByRole('heading', { name: 'Anunciar meus serviços' })).toBeInTheDocument();
    expect(readAuthReturn()).toBe('/conta');
  });

  it('abre o negócio já vinculado, inclusive uma segunda vez com a sessão restaurada', async () => {
    const { gateway } = mockGateway(session);
    const { professional } = createWorkFixtures();
    const createDraft = vi.spyOn(professional, 'createDraft');
    const firstVisit = open('/conta/profissional', gateway, professional);
    const businessPath = `/conta/profissional/${fixtureBusinessId}/perfil`;
    await waitFor(() => expect(screen.getByLabelText('URL de teste')).toHaveTextContent(businessPath));

    firstVisit.unmount();
    open(businessPath, gateway, professional);
    await waitFor(() => expect(screen.queryByText('Verificando sua sessão…')).not.toBeInTheDocument());
    expect(screen.getByLabelText('URL de teste')).toHaveTextContent(businessPath);
    expect(gateway.signIn).not.toHaveBeenCalled();
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('mostra erro de credenciais sem expor resposta técnica', async () => {
    const { gateway } = mockGateway();
    gateway.signIn = vi.fn().mockRejectedValue({ code: 'invalid_credentials', message: 'sensitive internals' });
    open('/entrar', gateway); await ready(); credentials();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.queryByText('sensitive internals')).not.toBeInTheDocument();
  });

  it('cadastro informa confirmação de e-mail sem criar sessão fictícia', async () => {
    const { gateway } = mockGateway();
    open('/criar-conta', gateway); await ready(); credentials();
    fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Pessoa de teste' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Enviamos um link de confirmação');
    expect(screen.getByRole('status')).toHaveTextContent('Confirme seu e-mail');
    expect(gateway.signUp).toHaveBeenCalledWith('test@example.invalid', 'somente-teste-123', 'Pessoa de teste', '/conta');
    expect(screen.getByLabelText('Senha', { exact: true })).toHaveValue('');
  });

  it('recuperação usa mensagem neutra quanto à existência da conta', async () => {
    const { gateway } = mockGateway();
    open('/recuperar-senha', gateway); await ready();
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'test@example.invalid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar instruções' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Se houver uma conta');
    expect(gateway.requestReset).toHaveBeenCalledWith('test@example.invalid', '/conta');
  });

  it('restaura sessão e sai, retirando acesso privado', async () => {
    const { gateway } = mockGateway(session);
    open('/conta', gateway); await ready();
    expect(await screen.findByRole('button', { name: /Sair da conta/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sair da conta/ }));
    expect(await screen.findByRole('link', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('não sobrescreve logout recente com restauração antiga de sessão', async () => {
    const { gateway, emit } = mockGateway();
    let resolve!: (value: AuthSession | null) => void;
    gateway.getSession = () => new Promise((done) => { resolve = done; });
    open('/conta', gateway);
    await act(async () => { emit(null); resolve(session); });
    expect(screen.queryByRole('button', { name: /Sair da conta/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('confirma código e remove a URL de callback ao concluir', async () => {
    const { gateway } = mockGateway();
    open('/auth/retorno?code=local-test-code', gateway);
    expect(await screen.findByText('E-mail confirmado. Você já pode usar o Pereirão.')).toBeInTheDocument();
    expect(gateway.completeCallback).toHaveBeenCalledWith('local-test-code');
    expect(screen.getByLabelText('URL de teste')).toHaveTextContent(/^\/$/);
  });

  it('confirma cadastro aberto em outro navegador sem o código PKCE local', async () => {
    const { gateway, emit } = mockGateway();
    gateway.confirmSignup = vi.fn(async () => { emit(session); });
    open('/auth/retorno?token_hash=signup-test-hash&type=email', gateway);
    expect(await screen.findByText('E-mail confirmado. Você já pode usar o Pereirão.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir minha conta' })).toHaveAttribute('href', '/conta');
    expect(gateway.confirmSignup).toHaveBeenCalledWith('signup-test-hash');
    expect(gateway.completeCallback).not.toHaveBeenCalled();
    expect(screen.getByLabelText('URL de teste')).toHaveTextContent(/^\/$/);
  });

  it('link de recuperação permite redefinir a senha e encerra sessão', async () => {
    const { gateway } = mockGateway();
    open('/auth/retorno?code=recovery-test&flow=recovery', gateway);
    await screen.findByRole('heading', { level: 1, name: 'Definir nova senha' });
    fireEvent.change(screen.getByLabelText('Nova senha', { exact: true }), { target: { value: 'nova-senha-teste-123' } });
    fireEvent.change(screen.getByLabelText('Confirme a nova senha'), { target: { value: 'nova-senha-teste-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeInTheDocument();
    expect(gateway.updatePassword).toHaveBeenCalledWith('nova-senha-teste-123');
    expect(gateway.signOut).toHaveBeenCalled();
  });

  it('aguarda um clique e deduplica a validação do link em um navegador sem estado anterior', async () => {
    const { gateway, emit } = mockGateway();
    let finish!: () => void;
    gateway.confirmRecovery = vi.fn(() => new Promise<void>((resolve) => {
      finish = () => { emit(session); resolve(); };
    }));
    gateway.hasRecoverySession = (value) => value?.user.id === session.user.id;
    const view = open('/auth/retorno?flow=recovery#token_hash=synthetic&type=recovery', gateway);
    const button = await screen.findByRole('button', { name: 'Continuar para redefinir senha' });
    expect(gateway.confirmRecovery).not.toHaveBeenCalled();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(gateway.confirmRecovery).toHaveBeenCalledExactlyOnceWith('synthetic');
    expect(gateway.completeCallback).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(await screen.findByLabelText('Nova senha', { exact: true })).toBeInTheDocument();
    expect(screen.getByLabelText('URL de teste')).not.toHaveTextContent('synthetic');
    view.unmount();
    const restarted = mockGateway(session);
    open('/redefinir-senha', restarted.gateway);
    expect(await screen.findByRole('link', { name: 'Solicitar novo link' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Nova senha', { exact: true })).not.toBeInTheDocument();
  });

  it.each([
    ['otp_expired', /expirou, já foi usado ou foi substituído/],
    ['validation_failed', /inválido/],
    ['unexpected_failure', /Verifique sua conexão/],
  ] as const)('oferece novo pedido quando a validação falha com %s', async (code, message) => {
    const { gateway } = mockGateway();
    gateway.confirmRecovery = vi.fn().mockRejectedValue({ code });
    open('/auth/retorno?flow=recovery#token_hash=synthetic&type=recovery', gateway);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar para redefinir senha' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('link', { name: 'Solicitar novo link' })).toBeInTheDocument();
    expect(gateway.updatePassword).not.toHaveBeenCalled();
  });

  it('explica a limitação de navegador nos links PKCE anteriores', async () => {
    const { gateway } = mockGateway();
    gateway.completeCallback = vi.fn().mockRejectedValue({ code: 'pkce_code_verifier_not_found' });
    open('/auth/retorno?flow=recovery&code=legacy', gateway);
    expect(await screen.findByRole('alert')).toHaveTextContent(/navegador em que você pediu a recuperação/);
    expect(screen.getByRole('link', { name: 'Solicitar novo link' })).toBeInTheDocument();
  });

  it('link inválido informa o erro sem aceitar um destino externo', async () => {
    const { gateway } = mockGateway();
    gateway.completeCallback = vi.fn().mockRejectedValue({ code: 'flow_state_expired' });
    open('/auth/retorno?code=expired', gateway);
    expect(await screen.findByRole('alert')).toHaveTextContent('Este link expirou');
    expect(safeReturnPath('https://evil.invalid')).toBe('/conta');
    expect(safeReturnPath('//evil.invalid')).toBe('/conta');
    expect(safeReturnPath('/conta/dados')).toBe('/conta/dados');
    expect(safeReturnPath('/conta/profissional/00000000-0000-4000-8000-000000000001/editar')).toContain('/editar');
    expect(safeReturnPath('/conta/profissional/../../evil/editar')).toBe('/conta');
    expect(safeReturnPath('/conta/gestao/00000000-0000-4000-8000-000000000001/clientes')).toBe('/conta/gestao/00000000-0000-4000-8000-000000000001/clientes');
    expect(safeReturnPath('/conta/gestao/../../buscar')).toBe('/conta');
  });

  it('cancela a assinatura de eventos ao desmontar', () => {
    const { gateway, unsubscribe } = mockGateway();
    const view = open('/', gateway);
    view.unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('cliente e gateway Supabase', () => {
  it('rejeita configurações de outros projetos e chaves não publicáveis', () => {
    expect(validPublicConfig('https://yazdjiwaksamizrbqewq.supabase.co', 'sb_publishable_test')).toBe(true);
    expect(validPublicConfig('https://other.supabase.co', 'sb_publishable_test')).toBe(false);
    expect(validPublicConfig('https://yazdjiwaksamizrbqewq.supabase.co', 'sb_secret_test')).toBe(false);
    expect(validPublicConfig(undefined, undefined)).toBe(false);
    expect(validPublicConfig('https://user:pass@yazdjiwaksamizrbqewq.supabase.co', 'sb_publishable_test')).toBe(false);
    expect(validPublicConfig('https://yazdjiwaksamizrbqewq.supabase.co?token=invalid', 'sb_publishable_test')).toBe(false);
  });

  it('deriva redirects da origem fornecida sem domínio de produção presumido', () => {
    expect(callbackUrl('http://localhost:5173')).toBe('http://localhost:5173/auth/retorno');
    expect(callbackUrl('https://preview.example.invalid', true)).toBe('https://preview.example.invalid/auth/retorno?flow=recovery');
    expect(() => callbackUrl('http://public.example.invalid')).toThrow();
  });

  it('configura confirmação e recuperação com PKCE e deduplica troca de código', async () => {
    const client = createClient<Database>('https://example.supabase.co', 'sb_publishable_test', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce' },
    });
    const signUp = vi.spyOn(client.auth, 'signUp').mockResolvedValue({ data: { user: null, session: null }, error: null });
    const reset = vi.spyOn(client.auth, 'resetPasswordForEmail').mockResolvedValue({ data: {}, error: null });
    const sdkSession: Session = { access_token: 'test-only', refresh_token: 'test-only', expires_in: 3600, token_type: 'bearer',
      user: { id: 'test-user', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
    const exchange = vi.spyOn(client.auth, 'exchangeCodeForSession').mockResolvedValue({ data: { user: sdkSession.user, session: sdkSession }, error: null });
    const gateway = createAuthGateway(client, () => 'https://preview.example.invalid');
    expect(await gateway.signUp('test@example.invalid', 'test-only', 'Teste')).toEqual({ confirmationRequired: true });
    expect(signUp).toHaveBeenCalledWith(expect.objectContaining({ options: { emailRedirectTo: 'https://preview.example.invalid/auth/retorno', data: { display_name: 'Teste' } } }));
    await gateway.signUp('test@example.invalid', 'test-only', 'Teste', '/conta/profissional/cadastro');
    expect(signUp).toHaveBeenLastCalledWith(expect.objectContaining({ options: { emailRedirectTo: 'https://preview.example.invalid/auth/retorno', data: { display_name: 'Teste' } } }));
    expect(readAuthReturn()).toBe('/conta/profissional/cadastro');
    await gateway.requestReset(' TEST@EXAMPLE.INVALID ');
    expect(reset).toHaveBeenCalledWith('test@example.invalid', { redirectTo: 'https://preview.example.invalid/auth/retorno?flow=recovery' });
    await Promise.all([gateway.completeCallback('test-code'), gateway.completeCallback('test-code')]);
    expect(exchange).toHaveBeenCalledOnce();
    signUp.mockRestore(); reset.mockRestore(); exchange.mockRestore();
  });

  it('envia apenas uma solicitação simultânea e propaga limites sem prometer entrega', async () => {
    const client = createClient<Database>('https://example.supabase.co', 'sb_publishable_test', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'reset-request-test' },
    });
    const gateway = createAuthGateway(client, () => 'https://app.pereirao.app.br');
    let finish!: () => void;
    const reset = vi.spyOn(client.auth, 'resetPasswordForEmail').mockImplementationOnce(() => new Promise((resolve) => {
      finish = () => resolve({ data: {}, error: null });
    }));
    const first = gateway.requestReset('first@example.invalid');
    await expect(gateway.requestReset('second@example.invalid')).rejects.toMatchObject({ code: 'reset_in_progress' });
    expect(reset).toHaveBeenCalledOnce();
    finish();
    await first;
    const rateLimit = { code: 'over_email_send_rate_limit', status: 429 };
    reset.mockRejectedValueOnce(rateLimit);
    await expect(gateway.requestReset('second@example.invalid')).rejects.toEqual(rateLimit);
    expect(authErrorMessage(rateLimit)).toMatch(/Aguarde/);
    reset.mockResolvedValueOnce({ data: {}, error: null });
    await expect(gateway.requestReset('second@example.invalid')).resolves.toBeUndefined();
    expect(reset).toHaveBeenCalledTimes(3);
  });

  it('isola o token de recuperação e o update da sessão principal', async () => {
    const create = (storageKey: string) => createClient<Database>('https://example.supabase.co', 'sb_publishable_test', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey },
    });
    const primary = create('primary-auth-test');
    const recovery = create('recovery-auth-test');
    const gateway = createAuthGateway(primary, () => 'https://app.pereirao.app.br', () => recovery);
    const sdkSession: Session = { access_token: `header.${btoa(JSON.stringify({ session_id: 'recovery-id' }))}.signature`,
      refresh_token: 'test-only', expires_in: 3600, token_type: 'bearer',
      user: { id: 'test-user', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
    const verify = vi.spyOn(recovery.auth, 'verifyOtp').mockResolvedValue({ data: { session: sdkSession, user: sdkSession.user }, error: null });
    const current = vi.spyOn(recovery.auth, 'getSession').mockResolvedValue({ data: { session: sdkSession }, error: null });
    const update = vi.spyOn(recovery.auth, 'updateUser').mockResolvedValue({ data: { user: sdkSession.user }, error: null });
    const end = vi.spyOn(recovery.auth, 'signOut').mockResolvedValue({ error: null });
    const primaryUpdate = vi.spyOn(primary.auth, 'updateUser');
    const primaryEnd = vi.spyOn(primary.auth, 'signOut');
    await expect(gateway.updatePassword('synthetic-password')).rejects.toMatchObject({ code: 'recovery_session_missing' });
    await gateway.confirmRecovery!('synthetic-token');
    expect(verify).toHaveBeenCalledExactlyOnceWith({ token_hash: 'synthetic-token', type: 'recovery' });
    expect(gateway.hasRecoverySession!(null)).toBe(true);
    current.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(gateway.updatePassword('synthetic-password')).rejects.toMatchObject({ code: 'recovery_session_missing' });
    await gateway.updatePassword('synthetic-password');
    expect(update).toHaveBeenCalledExactlyOnceWith({ password: 'synthetic-password' });
    expect(gateway.hasRecoverySession!(null)).toBe(false);
    await gateway.endRecoverySession!();
    expect(end).toHaveBeenCalledExactlyOnceWith({ scope: 'local' });
    expect(primaryUpdate).not.toHaveBeenCalled();
    expect(primaryEnd).not.toHaveBeenCalled();
  });

  it('não apresenta mensagens técnicas desconhecidas', () => {
    expect(authErrorMessage(new Error('token=do-not-display'))).not.toContain('token');
  });
});

describe('destino de autenticação', () => {
  it('mantém o destino entre recargas e usa somente caminhos locais permitidos', () => {
    rememberAuthReturn('/conta/profissional/cadastro');
    expect(readAuthReturn()).toBe('/conta/profissional/cadastro');
    rememberAuthReturn('https://evil.invalid');
    expect(readAuthReturn()).toBe('/conta');
    clearAuthReturn();
    expect(readAuthReturn()).toBe('/conta');
  });

  it('descarta destinos expirados ou corrompidos', () => {
    localStorage.setItem('pereirao.auth.return', JSON.stringify({ path: '/conta/dados', at: Date.now() - 25 * 3600 * 1000 }));
    expect(readAuthReturn()).toBe('/conta');
    localStorage.setItem('pereirao.auth.return', '{');
    expect(readAuthReturn()).toBe('/conta');
  });

  it('retoma o cadastro após a confirmação sem exigir query dinâmica no redirect', async () => {
    const { gateway } = mockGateway();
    rememberAuthReturn('/conta/dados');
    open('/auth/retorno?code=confirmed', gateway);
    expect(await screen.findByRole('heading', { level: 1, name: 'Dados da conta' })).toBeInTheDocument();
    expect(readAuthReturn()).toBe('/conta');
  });
});
