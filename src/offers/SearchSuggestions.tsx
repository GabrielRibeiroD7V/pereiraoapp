import { useEffect, useId, useState } from 'react';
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

export function SearchSuggestionInput({ id, value, onChange, placeholder, city, area = '', kind = '', providerType = '', submitted = '' }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  submitted?: string;
} & Pick<OfferFilters, 'city'> & Partial<Pick<OfferFilters, 'area' | 'kind' | 'providerType'>>) {
  const repository = useOffers(), listId = useId();
  const [open, setOpen] = useState(false);
  const [response, setResponse] = useState<{ key: string; results: SearchResult[] } | null>(null);
  const query = value.trim().slice(0, 200);
  const key = JSON.stringify([query, city, area, kind, providerType]);
  const eligible = open && query !== submitted && query.replace(/[^\p{L}\p{N}]/gu, '').length >= 3;
  useEffect(() => {
    if (!eligible || !repository) return;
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
  }, [eligible, repository, key, query, city, area, kind, providerType]);
  const results = eligible && response?.key === key ? response.results : [];
  return <div className="search-suggestion-field"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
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
        <Link to={result.url} onClick={() => setOpen(false)}>
          <SearchResultAvatar result={result} />
          <span><strong>{result.title}</strong><small>{kindLabel[result.kind]}</small></span>
        </Link>
      </li>)}
    </ul>}
  </div>;
}
