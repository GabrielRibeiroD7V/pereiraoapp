import { useState } from 'react';
import { SearchSuggestionInput } from '../offers/SearchSuggestions';
import { useCategoryCatalog } from '../categories/catalog';
import { Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { FormEvent } from 'react';
import { routes } from '../app/routes';

export function SearchField() {
  const navigate = useNavigate();
  const catalog = useCategoryCatalog();
  const [query, setQuery] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    const params = new URLSearchParams();
    if (term) params.set('q', term);
    navigate(`${routes.search}${params.size ? `?${params}` : ''}`);
  }

  return (
    <form className="search-field" role="search" onSubmit={submit}>
      <Search className="search-field__leading" size={22} aria-hidden="true" />
      <label className="visually-hidden" htmlFor="home-search">Buscar serviços ou profissionais</label>
      <SearchSuggestionInput id="home-search" value={query} onChange={setQuery} city="todas" categories={catalog.data}
        placeholder="Serviços, empresas ou categorias" />
      <button type="submit" aria-label="Pesquisar"><Search size={22} aria-hidden="true" /></button>
    </form>
  );
}
