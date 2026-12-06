import { useCallback } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import { useOffers } from './OffersProvider';

export function OfferPhoto({ path, privateView = false, alt = 'Foto do item' }: {
  path: string;
  privateView?: boolean;
  alt?: string;
}) {
  const repository = useOffers(privateView);
  const { session } = useAuth();
  const scope = privateView ? session?.user.id : 'public';
  const load = useCallback(() => repository && scope ? repository.image(path) : Promise.resolve(''), [repository, path, scope]);
  const state = usePublicQuery(`offer-photo:${scope}:${path}`, load, false, privateView ? 0 : 45_000, { cacheScope: privateView ? undefined : repository ?? undefined });
  return state.data && !state.error ? <img className="offer-photo" src={state.data} alt={alt}
    loading="lazy" decoding="async" referrerPolicy="no-referrer" />
    : <p className="field-help">{state.error ? 'Foto indisponível' : 'Carregando foto…'}</p>;
}
