import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

export function validPublicConfig(url: string | undefined, key: string | undefined) {
  if (!url || !key?.startsWith('sb_publishable_')) return false;
  try {
    const parsed = new URL(url);
    return parsed.origin === 'https://yazdjiwaksamizrbqewq.supabase.co' && parsed.pathname === '/'
      && !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
  } catch { return false; }
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

// Mantém o prazo até o término da leitura do corpo da resposta.
const boundedFetch: typeof fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  if (method === 'POST' && url.pathname === '/rest/v1/professional_registration_backups') {
    init = { ...init, keepalive: true };
  }
  const source = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  if (typeof AbortSignal.timeout === 'function' && typeof AbortSignal.any === 'function') {
    const timeout = AbortSignal.timeout(25_000);
    return fetch(input, { ...init, signal: source ? AbortSignal.any([source, timeout]) : timeout });
  }
  const controller = new AbortController();
  const cancel = () => controller.abort(source?.reason);
  if (source?.aborted) cancel();
  else source?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException('Tempo limite da conexão', 'TimeoutError')), 25_000);
  controller.signal.addEventListener('abort', () => {
    clearTimeout(timer);
    source?.removeEventListener('abort', cancel);
  }, { once: true });
  return fetch(input, { ...init, signal: controller.signal });
};

// Ausência de configuração não bloqueia o marketplace público nem o build.
export const supabase = validPublicConfig(url, key) ? createClient<Database>(url!, key!, {
  global: { fetch: boundedFetch },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
}) : null;

// A sessão criada pelo link de recuperação não substitui uma sessão de uso normal.
export function createRecoveryClient() {
  return validPublicConfig(url, key) ? createClient<Database>(url!, key!, {
    global: { fetch: boundedFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'pereirao-password-recovery' },
  }) : null;
}

// Marketplace sempre consulta como visitante, inclusive com proprietário logado.
// Não lê, copia ou persiste a sessão do cliente acima.
export const publicSupabase = validPublicConfig(url, key) ? createClient<Database>(url!, key!, {
  global: { fetch: boundedFetch },
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'pereirao-public-read' },
}) : null;
