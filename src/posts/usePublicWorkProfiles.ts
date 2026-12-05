import { useCallback } from 'react';
import { useMarketplace } from '../marketplace/MarketplaceProvider';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import type { PublicProvider } from '../marketplace/types';

export function usePublicWorkProfiles(slugs: string[]) {
  const marketplace = useMarketplace();
  const key = JSON.stringify([...new Set(slugs)].sort());
  const load = useCallback(async (signal: AbortSignal) => {
    const profiles: Record<string, PublicProvider> = Object.create(null);
    if (!marketplace) return profiles;
    const names = JSON.parse(key) as string[];
    for (let index = 0; index < names.length && !signal.aborted; index += 4) {
      await Promise.all(names.slice(index, index + 4).map(async slug => {
        try {
          const provider = await marketplace.getProvider(decodeURIComponent(slug), signal);
          if (provider) profiles[slug] = provider;
        } catch { /* Um perfil indisponível não fornece contatos a este card. */ }
      }));
    }
    return profiles;
  }, [key, marketplace]);
  return usePublicQuery(`work-profiles:${key}`, load, true).data;
}
