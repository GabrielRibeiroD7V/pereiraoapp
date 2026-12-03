import { useCallback } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import { useOffers } from './OffersProvider';
import type { Offer } from './model';

export function offerKey(offer: Offer) {
  return `${offer.source}:${offer.id}`;
}

export function useProfileOffers(businessId: string, includePrivate = false) {
  const repository = useOffers(includePrivate);
  const { session } = useAuth();
  const scope = includePrivate ? session?.user.id : 'public';
  const load = useCallback(async () => {
    if (!businessId || !repository || !scope) return null;
    const offers = await repository.list(businessId, includePrivate);
    const active = offers.filter(offer => offer.active && offer.business_id === businessId);
    return [...new Map(active.map(offer => [offerKey(offer), offer])).values()];
  }, [businessId, repository, includePrivate, scope]);
  const state = usePublicQuery(`profile-offers:${businessId}:${scope}`, load);
  const items = state.error ? undefined : state.data;
  return {
    available: !!repository,
    state,
    services: items?.filter(offer => offer.kind === 'service'),
    products: items?.filter(offer => offer.kind === 'product' && offer.featured),
  };
}
