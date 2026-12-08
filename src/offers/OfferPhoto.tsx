import { useCallback, useRef } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import { useOffers } from './OffersProvider';

export function OfferPhoto({ path, privateView = false, alt = 'Foto do item' }: {
  path: string;
  privateView?: boolean;
  alt?: string;
}) {
  const repository = useOffers(privateView);
  const retried = useRef<string | null>(null);
  const retried = useRef<string | null>(null);
  const { session } = useAuth();
  const scope = privateView ? session?.user.id : 'public';
  const load = useCallback(() => repository && scope ? repository.image(path, privateView ? 60 : 300) : Promise.resolve(''), [repository, path, scope, privateView]);
  const state = usePublicQuery(`offer-photo:${scope}:${path}`, load, false, privateView ? 0 : 240_000, { cacheScope: privateView ? undefined : repository ?? undefined });
  return state.data && !state.error ? <img className="offer-photo" src={state.data} alt={alt}
    loading="lazy" decoding="async" onError={() => { if (retried.current !== path) { retried.current = path; state.retry(); } }} onError={() => { const key = `${scope}:${path}`; if (retried.current !== key) { retried.current = key; state.retry(); } }} referrerPolicy="no-referrer" />
    : <p className="field-help">{state.error ? 'Foto indisponível' : 'Carregando foto…'}</p>;
}
