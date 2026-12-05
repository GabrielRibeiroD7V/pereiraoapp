import {useReturnRevision} from '../hooks/useReturnRevision';
import { useEffect, useState } from 'react';

type CacheEntry = { data: unknown; expiresAt: number };
const publicQueryCache = new Map<string, CacheEntry>();
const sharedLoads = new Map<string, Promise<unknown>>();
const scopeIds = new WeakMap<object, number>();
let nextScopeId = 0;
let cacheVersion = 0;

function scopedKey(key: string, scope?: object) {
  if (!scope) return key;
  if (!scopeIds.has(scope)) scopeIds.set(scope, ++nextScopeId);
  return scopeIds.get(scope) + ':' + key;
}
export function invalidatePublicQueries() {
  cacheVersion++;
  publicQueryCache.clear();
  sharedLoads.clear();
  window.dispatchEvent(new Event('pereirao:refresh'));
}
function cached<T>(key: string) {
  const entry = publicQueryCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) publicQueryCache.delete(key);
    return undefined;
  }
  return entry.data as T;
}

// Chave inclui todos os parâmetros; respostas antigas não substituem uma nova busca.
export function usePublicQuery<T>(key: string, load: (signal: AbortSignal) => Promise<T>, keepPreviousData = false, cacheMs = 0,
  { cacheScope, enabled = true }: { cacheScope?: object; enabled?: boolean } = {},
) {
  key = scopedKey(key, cacheScope);
  const resume=useReturnRevision();
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<{ key: string; data?: T; error?: boolean; loading: boolean }>(() => {
    const data = cacheMs ? cached<T>(key) : undefined;
    return data === undefined ? { key, loading: true } : { key, data, loading: false };
  });
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const version = cacheVersion;
    const restored = cacheMs ? cached<T>(key) : undefined;
    if (cacheScope && restored !== undefined) {
      setState({ key, data: restored, loading: false });
      return;
    }
    setState(old => old.key === key && old.data !== undefined
      ? {...old, loading:false, error:false}
      : restored !== undefined
        ? {key, data:restored, loading:false}
        : keepPreviousData && old.key === key ? {...old, loading:true, error:false} : { key, loading: true });
    // Catálogos públicos compartilham uma leitura entre a página e as sugestões.
    // Uma navegação pode cancelar sua inscrição sem abortar a leitura dos demais.
    let request = cacheScope ? sharedLoads.get(key) as Promise<T> | undefined : undefined;
    if (!request) {
      request = load(cacheScope ? new AbortController().signal : controller.signal);
      if (cacheScope) {
        const shared = request;
        sharedLoads.set(key, shared);
        const release = () => { if (sharedLoads.get(key) === shared) sharedLoads.delete(key); };
        void shared.then(release, release);
      }
    }
    void request.then(data => {
      if (controller.signal.aborted || version !== cacheVersion) return;
      if (cacheMs) {
        publicQueryCache.set(key, {data, expiresAt: Date.now() + cacheMs});
        if (publicQueryCache.size > 100) publicQueryCache.delete(publicQueryCache.keys().next().value!);
      }
      setState({ key, data, loading: false });
    }).catch(() => {
      if (!controller.signal.aborted && version === cacheVersion) {
        setState(old => ({ ...old, key, error: true, loading: false }));
      }
    });
    return () => controller.abort();
  }, [key, load, attempt,resume,keepPreviousData,cacheMs,cacheScope,enabled]);
  const current = enabled && state.key === key ? state : { loading: true, data: undefined, error: undefined };
  return { data: current.data, loading: current.loading, error: current.error, retry: () => { publicQueryCache.delete(key); retry((n) => n + 1); } };
}
