import { useCallback } from 'react';
import { useMarketplace } from './MarketplaceProvider';
import { usePublicQuery } from './usePublicQuery';

export function useSearchCities() {
  const market = useMarketplace();
  const load = useCallback(async (signal: AbortSignal) =>
    market ? (await market.getCities(signal)).map(city => ({ ...city, stateCode: city.state })) : [], [market]);
  return usePublicQuery('search-cities', load, false, 60_000, { cacheScope: market ?? undefined });
}
