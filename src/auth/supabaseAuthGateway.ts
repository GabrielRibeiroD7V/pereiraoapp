import {detachPushOnLogout,pushTimeout} from '../push/logout';
import {sessionIdentity} from '../push/device';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../lib/database.types';
import type { AuthGateway, AuthSession } from './types';
import { rememberAuthReturn } from './flowState';

function mapSession(session: Session | null): AuthSession | null {
  if (!session) return null;
  const name: unknown = session.user.user_metadata.display_name;
  return { pushSessionId:sessionIdentity(session.access_token), user: { id: session.user.id, email: session.user.email ?? null,
    displayName: typeof name === 'string' ? name : '' } };
}

export function callbackUrl(origin: string, recovery = false) {
  const url = new URL('/auth/retorno', origin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('Invalid callback origin');
  if (recovery) url.searchParams.set('flow', 'recovery');
  return url.href;
}

export function createAuthGateway(client: SupabaseClient<Database>, origin: () => string,
  makeRecoveryClient: () => SupabaseClient<Database> | null = () => client): AuthGateway {
  let sessionSnapshot:Session|null=null;
  let confirmation: { tokenHash: string; pending: Promise<void> } | null = null;
  let callback: { code: string; recovery: boolean; flowId?: string; pending: Promise<void> } | null = null;
  let recoveryGrant: { sessionId: string; userId: string; expiresAt: number; client: SupabaseClient<Database>; updated: boolean } | null = null;
  let requestingReset = false;

  function authorizeRecovery(session: Session | null, recoveryClient: SupabaseClient<Database>) {
    const sessionId = sessionIdentity(session?.access_token);
    if (!session || !sessionId) throw { code: 'recovery_session_missing' };
    recoveryGrant = { sessionId, userId: session.user.id, expiresAt: Date.now() + 15 * 60_000, client: recoveryClient, updated: false };
  }

  function matchesRecoverySession(grant: NonNullable<typeof recoveryGrant>, session: AuthSession | null) {
    return session?.user.id === grant.userId && session.pushSessionId === grant.sessionId;
  }

  function hasRecoverySession(session: AuthSession | null) {
    return !!recoveryGrant && !recoveryGrant.updated && Date.now() < recoveryGrant.expiresAt &&
      (recoveryGrant.client !== client || matchesRecoverySession(recoveryGrant, session));
  }

  const gateway: AuthGateway = {
    async getProfile() {
      const { data: identity, error: authError } = await client.auth.getUser();
      if (authError || !identity.user) throw authError ?? { code: 'invalid_credentials' };
      const { data, error } = await client.from('profiles').select('display_name,avatar_url').eq('id', identity.user.id).single();
      if (error) throw error;
      return { displayName: data.display_name, avatarUrl: data.avatar_url };
    },
    async updateProfile(displayName) {
      const name = displayName.trim();
      if (name.length < 2 || name.length > 100) throw { code: 'invalid_profile_name' };
      const { data: identity, error: authError } = await client.auth.getUser();
      if (authError || !identity.user) throw authError ?? { code: 'invalid_credentials' };
      const { data, error } = await client.from('profiles').update({ display_name: name }).eq('id', identity.user.id).select('id').single();
      if (error || !data) throw error ?? { code: 'invalid_credentials' };
    },
    async getSession() {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      sessionSnapshot=data.session;
      return mapSession(data.session);
    },
    subscribe(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {sessionSnapshot=session;listener(mapSession(session));});
      // Callback síncrono: não executar chamadas Supabase dentro do lock de Auth.
      return () => data.subscription.unsubscribe();
    },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    async signUp(email, password, displayName, next) {
      rememberAuthReturn(next);
      const { data, error } = await client.auth.signUp({ email, password, options: {
        emailRedirectTo: callbackUrl(origin()), data: { display_name: displayName },
      } });
      if (error) throw error;
      return { confirmationRequired: !data.session };
    },
    async requestReset(email, next) {
      if (requestingReset) throw { code: 'reset_in_progress' };
      requestingReset = true;
      try {
        const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: callbackUrl(origin(), true) });
        if (error && error.code !== 'user_not_found') throw error;
        rememberAuthReturn(next);
      } finally {
        requestingReset = false;
      }
    },
    hasRecoverySession,
    async updatePassword(password) {
      const grant = recoveryGrant;
      if (!grant || grant.updated || Date.now() >= grant.expiresAt) throw { code: 'recovery_session_missing' };
      const { data, error: sessionError } = await grant.client.auth.getSession();
      if (sessionError) throw sessionError;
      if (grant !== recoveryGrant || !matchesRecoverySession(grant, mapSession(data.session))) throw { code: 'recovery_session_missing' };
      const { error } = await grant.client.auth.updateUser({ password });
      if (error) throw error;
      grant.updated = true;
    },
    async endRecoverySession() {
      const grant = recoveryGrant;
      if (!grant?.updated) return;
      if (grant.client === client) {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        if (matchesRecoverySession(grant, mapSession(data.session))) await gateway.signOut();
      } else {
        const { error } = await grant.client.auth.signOut({ scope: 'local' });
        if (error) throw error;
      }
      if (recoveryGrant === grant) recoveryGrant = null;
    },
    async deleteAccount(password) {
      const { error } = await client.functions.invoke('delete-account', { body: { password } });
      if (error) {
        const response = 'context' in error ? error.context : undefined;
        if (response instanceof Response && response.status === 401) throw { code: 'invalid_credentials' };
        throw error;
      }
      await client.auth.signOut({ scope: 'local' });
    },
    async signOut() {
      let current=sessionSnapshot;
      try{const {data}=await pushTimeout(client.auth.getSession());current=data.session??current;}catch{}
      await detachPushOnLogout(current?.user.id??'',current?.access_token,client.rpc.bind(client) as unknown as Parameters<typeof detachPushOnLogout>[2]).catch(()=>{});
      // Local scope clears this browser even offline and preserves other devices.
      const {error}=await client.auth.signOut({scope:'local'});
      if(error && (await client.auth.getSession()).data.session)throw error;
    },
    confirmSignup(tokenHash) {
      if (confirmation?.tokenHash === tokenHash) return confirmation.pending;
      const pending = (async () => {
        const { data, error } = await client.auth.verifyOtp({ type: 'email', token_hash: tokenHash });
        if (error) throw error;
        if (!data.session) throw { code: 'otp_expired' };
      })();
      confirmation = { tokenHash, pending };
      return pending;
    },
    async confirmRecovery(tokenHash) {
      recoveryGrant = null;
      const recoveryClient = makeRecoveryClient();
      if (!recoveryClient) throw { code: 'recovery_session_missing' };
      const { data, error } = await recoveryClient.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash });
      if (error) throw error;
      authorizeRecovery(data.session, recoveryClient);
    },
    completeCallback(code, { recovery = false, flowId } = { recovery: false }) {
      // Uma troca por código, inclusive com efeitos duplicados do StrictMode.
      if (callback?.code === code && callback.recovery === recovery && callback.flowId === flowId) return callback.pending;
      const pending = (async () => {
        if (recovery) recoveryGrant = null;
        const { data, error } = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
        if (error) throw error;
        if (recovery && (!('redirectType' in data) || data.redirectType !== 'recovery')) throw { code: 'invalid_recovery_link' };
        if (recovery) authorizeRecovery(data.session, client);
      })();
      callback = { code, recovery, flowId, pending };
      return pending;
    },
  };
  return gateway;
}
