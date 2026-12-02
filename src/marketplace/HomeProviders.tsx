import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ProviderList } from '../components/ProviderList';
import { useMarketplace } from './MarketplaceProvider';
import { usePublicQuery } from './usePublicQuery';
import { QueryStatus } from './QueryStatus';
export function HomeProviders() {
  const repository = useMarketplace();
  const load = useCallback(async (signal: AbortSignal) => {
    if (!repository) return [];
    if (repository.recentProviders) return repository.recentProviders(signal);
    const { items } = await repository.search({ query: '', categoryId: '', cityId: '', type: '' }, 1, signal);
    return items.slice(0, 8);
  }, [repository]);
  const state = usePublicQuery('home', load, true, 30_000);
  if (!repository) return <ProviderList providers={[]} />;
  return <><QueryStatus {...state} />{state.data && <><ProviderList providers={state.data} carousel />{state.data.length > 0 && <Link className="text-link" to="/buscar">Ver profissionais</Link>}</>}</>;
}
