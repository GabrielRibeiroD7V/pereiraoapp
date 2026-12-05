import { useEffect, useId, useRef, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { matchingCategories } from '../categories/segments';
import { Link } from 'react-router-dom';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { PublicImage } from '../marketplace/PublicImage';
import { useOffers } from './OffersProvider';
import { kindLabel } from './model';
import type { OfferFilters, SearchResult } from './model';

export function SearchResultAvatar({ result, defer }: { result: SearchResult; defer?: boolean }) {
  return <span className="search-result-avatar" aria-hidden="true">
    {result.business_id && result.avatar_path
      ? <PublicImage businessId={result.business_id} path={result.avatar_path} alt="" avatar defer={defer} />
      : <ProfileAvatar business={Boolean(result.business_id)} />}
  </span>;
}

export const isSearchSuggestionTerm = (value: string) => value.replace(/[^\p{L}\p{N}]/gu, '').length >= 3;

export function SearchSuggestionInput({ id, value, onChange, placeholder, city, region = '', area = '', kind = '', providerType = '', submitted = '', liveResults, categories }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  submitted?: string;
  liveResults?: SearchResult[];
  categories?: readonly { id: string; name: string }[];
} & Pick<OfferFilters, 'city'> & Partial<Pick<OfferFilters, 'region' | 'area' | 'kind' | 'providerType'>>) {
  const repository = useOffers(), listId = useId();
  const field = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [response, setResponse] = useState<{ key: string; results: SearchResult[] } | null>(null);
  const query = value.trim().slice(0, 200);
  const key = JSON.stringify([query, city, region, area, kind, providerType]);
  const eligible = open && query !== submitted && isSearchSuggestionTerm(query);
  const usesLiveResults = liveResults !== undefined;
  useEffect(() => {
    if (usesLiveResults || !eligible || !repository) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const results = await repository.search({ query, city, region, area, kind, page: 1, providerType }, controller.signal);
        if (!controller.signal.aborted) setResponse({ key, results: results.slice(0, 5) });
      } catch {
        if (!controller.signal.aborted) setResponse(null);
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [usesLiveResults, eligible, repository, key, query, city, region, area, kind, providerType]);
  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !field.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open]);
  const results = eligible ? (liveResults ?? (response?.key === key ? response.results : [])).slice(0, 5) : [];
  const categoryMatches = eligible ? matchingCategories(categories, query).slice(0, 3) : [];
  const total = categoryMatches.length + results.length;
  function categoryLink(id: string) {
    const params = new URLSearchParams({ categoria: id, cidade: city });
    if (city === 'todas' && region) params.set('regiao', region);
    if (providerType) params.set('tipo', providerType);
    return `/buscar?${params}`;
  }
  return <div className="search-suggestion-field" ref={field}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.currentTarget.querySelector('input')?.focus();
        setOpen(false);
      }
    }}>
    <input id={id} name="q" type="search" maxLength={200} value={value} placeholder={placeholder}
      enterKeyHint="search" autoComplete="off" aria-controls={total ? listId : undefined}
      onFocus={() => setOpen(true)} onChange={event => { setOpen(true); onChange(event.target.value); }} />
    <span className="visually-hidden" role="status">{total ? total + ' sugestões de busca' : ''}</span>
    {total > 0 && <ul id={listId} className="search-suggestions" aria-label="Sugestões de busca">
      {categoryMatches.map(category => <li key={category.id}>
        <Link to={categoryLink(category.id)} onPointerDown={event => {
          if (event.button === 0) event.preventDefault();
        }} onClick={() => setOpen(false)}>
          <span className="search-result-avatar" aria-hidden="true"><LayoutGrid /></span>
          <span><strong>{category.name}</strong><small>Categoria</small></span>
        </Link>
      </li>)}
      {results.map(result => <li key={result.kind + ':' + result.url}>
        <Link to={result.url}
          onPointerDown={event => {
            // O toque no Safari pode desfocar o campo antes de o link receber o clique.
            if (event.button === 0) event.preventDefault();
          }}
          onClick={() => setOpen(false)}>
          <SearchResultAvatar result={result} />
          <span><strong>{result.title}</strong><small>{result.provider?.type === 'empresa' ? 'Empresa' : kindLabel[result.kind]}</small></span>
        </Link>
      </li>)}
    </ul>}
  </div>;
}
