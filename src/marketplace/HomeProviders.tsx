import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCallback } from 'react';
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
  const state = usePublicQuery('home', load, false, 60_000, { cacheScope: repository ?? undefined });
  if (!repository) return <ProviderList providers={[]} />;
  return <><QueryStatus {...state} />{!state.error && state.data && <>
    <ProviderList providers={state.data} carousel />
    {state.data.length > 0 && <Link className="button button--secondary home-provider-action" to="/buscar?cidade=todas&resultado=provider">
      Ver profissionais <ArrowRight size={16} aria-hidden="true" />
    </Link>}
  </>}</>;
}
