import { UserRound } from 'lucide-react';
import { ProviderCard } from './ProviderCard';
import { useRef } from 'react';
import type { PublicProvider } from '../marketplace/types';
import { ContentState } from './ContentState';

export function ProviderList({ providers, carousel = false }: { providers: readonly PublicProvider[]; carousel?: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  function move(direction: number) {
    list.current?.scrollBy({ left: direction * list.current.clientWidth * .8, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  if (providers.length === 0) {
    return <ContentState icon={UserRound} title="Novos profissionais em breve">
      Os perfis de profissionais e empresas da sua cidade aparecerão aqui.
    </ContentState>;
  }

  return (
    <div className={carousel ? 'public-carousel' : undefined}>
    <ul className="provider-list public-provider-list" ref={list} tabIndex={carousel ? 0 : undefined} aria-label={carousel ? 'Profissionais cadastrados' : undefined}
      onKeyDown={carousel ? (event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1); } } : undefined}>
      {providers.map(provider => <ProviderCard key={provider.id}
        provider={{ ...provider, location: [provider.city.name, provider.city.state].filter(Boolean).join(', ') }}
        to={`/prestadores/${encodeURIComponent(provider.slug)}`} />)}
    </ul>
    {carousel && providers.length > 1 && <div className="public-carousel-controls" role="group" aria-label="Controles dos profissionais"><button className="button button--secondary" onClick={() => move(-1)} aria-label="Profissionais anteriores">←</button><button className="button button--secondary" onClick={() => move(1)} aria-label="Próximos profissionais">→</button></div>}
    </div>
  );
}
