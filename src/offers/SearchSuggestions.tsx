import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { PublicImage } from '../marketplace/PublicImage';
import { useOffers } from './OffersProvider';
import { kindLabel } from './model';
import type { OfferFilters, SearchResult } from './model';

export function SearchResultAvatar({ result }: { result: SearchResult }) {
  return <span className="search-result-avatar" aria-hidden="true">
    {result.business_id && result.avatar_path
      ? <PublicImage businessId={result.business_id} path={result.avatar_path} alt="" avatar />
      : <ProfileAvatar business={Boolean(result.business_id)} />}
  </span>;
}

export const isSearchSuggestionTerm = (value: string) => value.replace(/[^\p{L}\p{N}]/gu, '').length >= 3;

export function SearchSuggestionInput({ id, value, onChange, placeholder, city, area = '', kind = '', providerType = '', submitted = '', liveResults }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  submitted?: string;
  liveResults?: SearchResult[];
} & Pick<OfferFilters, 'city'> & Partial<Pick<OfferFilters, 'area' | 'kind' | 'providerType'>>) {
  const repository = useOffers(), listId = useId();
  const field = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [response, setResponse] = useState<{ key: string; results: SearchResult[] } | null>(null);
  const query = value.trim().slice(0, 200);
  const key = JSON.stringify([query, city, area, kind, providerType]);
  const eligible = open && query !== submitted && isSearchSuggestionTerm(query);
  const usesLiveResults = liveResults !== undefined;
  useEffect(() => {
    if (usesLiveResults || !eligible || !repository) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const results = await repository.search({ query, city, area, kind, page: 1, providerType }, controller.signal);
        if (!controller.signal.aborted) setResponse({ key, results: results.slice(0, 5) });
      } catch {
        if (!controller.signal.aborted) setResponse(null);
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [usesLiveResults, eligible, repository, key, query, city, area, kind, providerType]);
  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !field.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open]);
  const results = eligible ? (liveResults ?? (response?.key === key ? response.results : [])).slice(0, 5) : [];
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
      enterKeyHint="search" autoComplete="off" aria-controls={results.length ? listId : undefined}
      onFocus={() => setOpen(true)} onChange={event => { setOpen(true); onChange(event.target.value); }} />
    <span className="visually-hidden" role="status">{results.length ? results.length + ' sugestões de busca' : ''}</span>
    {results.length > 0 && <ul id={listId} className="search-suggestions" aria-label="Sugestões de busca">
      {results.map(result => <li key={result.kind + ':' + result.url}>
        <Link to={result.url}
          onPointerDown={event => {
            // O toque no Safari pode desfocar o campo antes de o link receber o clique.
            if (event.button === 0) event.preventDefault();
          }}
          onClick={() => setOpen(false)}>
          <SearchResultAvatar result={result} />
          <span><strong>{result.title}</strong><small>{kindLabel[result.kind]}</small></span>
        </Link>
      </li>)}
    </ul>}
  </div>;
}
