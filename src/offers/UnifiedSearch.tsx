import { useCallback, useEffect, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { PublicImage } from '../marketplace/PublicImage';
import { useWorkContactAccess } from '../posts/WorkContactLinks';
import { OfferPhoto } from './OfferPhoto';
import { ServiceCardActions } from './ServiceCardActions';
import { ProviderCard } from '../components/ProviderCard';
import { CitySelect } from '../locations/CitySelect';
import { cityLabel, regionLabel } from '../locations/cities';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import { useSearchCities } from '../marketplace/useSearchCities';
import { QueryStatus } from '../marketplace/QueryStatus';
import { Pagination } from '../marketplace/Pagination';
import { pageNumber, readFilters, validSlug } from '../marketplace/validation';
import { CategoryOptions } from '../categories/CategoryOptions';
import { useCategoryCatalog } from '../categories/catalog';
import { formatPrice } from '../work/validation';
import { useOffers } from './OffersProvider';
import { kindLabel } from './model';
import { isSearchSuggestionTerm, SearchResultAvatar, SearchSuggestionInput } from './SearchSuggestions';
import type { ResultKind } from './model';

const tabs = [
  ['', 'Tudo'], ['service', 'Serviços'], ['product', 'Produtos'],
  ['provider', 'Profissionais'], ['project', 'Projetos'],
] as const;

export function UnifiedSearch() {
  const [params, setParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  const navigationType = useNavigationType();
  const repository = useOffers();
  const canContact = useWorkContactAccess();
  const { query: submitted, categoryId: area, type } = readFilters(params);
  const rawCity = params.get('cidade') ?? '';
  const city = rawCity !== 'todas' && validSlug(rawCity) ? rawCity : '';
  const rawRegion = params.get('regiao') ?? '';
  const region = !city && /^[A-Z]{2}$/.test(rawRegion) ? rawRegion : '';
  const kind = tabs.find(([id]) => id === params.get('resultado'))?.[0] ?? '';
  const page = pageNumber(params.get('pagina'));
  const [term, setTerm] = useState(submitted);
  const [cityInput, setCityInput] = useState(city);
  const [regionInput, setRegionInput] = useState(region);
  const [areaInput, setAreaInput] = useState(area);
  const [typeInput, setTypeInput] = useState(type);
  // Voltar ou avançar restaura os filtros da URL, inclusive entre abas com os mesmos filtros.
  useEffect(() => {
    setTerm(submitted);
    setCityInput(city);
    setRegionInput(region);
    setAreaInput(area);
    setTypeInput(type);
  }, [locationKey, navigationType, submitted, city, region, area, type]);

  const catalog = useCategoryCatalog();
  const cities = useSearchCities();
  const loadActivities = useCallback(() => repository?.catalog?.() ?? Promise.resolve(null), [repository]);
  const activityCatalog = usePublicQuery('search-activities', loadActivities, false, 60_000, { cacheScope: repository ?? undefined, enabled: Boolean(area) });
  const activityIds = new Set(activityCatalog.data?.links.filter(link => link.area_id === area).map(link => link.activity_id));
  const activities = activityCatalog.data?.activities.filter(activity => activity.kind !== 'product' && activityIds.has(activity.id)) ?? [];

  const query = term.trim().slice(0, 200);
  const editing = query !== submitted;
  const [settledTerm, setSettledTerm] = useState(submitted);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledTerm(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  const queryCity = (editing ? cityInput : city) || 'todas';
  const queryRegion = queryCity === 'todas' ? (editing ? regionInput : region) : '';
  const queryArea = area;
  const queryType = editing ? typeInput : type;
  const queryPage = editing ? 1 : page;
  const ready = !editing || isSearchSuggestionTerm(query);
  const waiting = editing && settledTerm !== query;
  const load = useCallback((signal: AbortSignal) =>
    repository?.search({ query, city: queryCity, region: queryRegion, area: queryArea, kind, page: queryPage, providerType: queryType }, signal)
      ?? Promise.resolve([]),
  [repository, query, queryCity, queryRegion, queryArea, kind, queryPage, queryType]);
  const state = usePublicQuery(JSON.stringify([query, queryCity, queryRegion, queryArea, kind, queryPage, queryType]), load, false, 120_000, { cacheScope: repository ?? undefined, enabled: ready && !waiting });
  const shown = ready && !waiting && !state.error ? state.data : undefined;

  function updateCity(next: string) {
    const previous = cities.data?.find(item => item.id === cityInput);
    if (!next && previous) setRegionInput(previous.stateCode);
    setCityInput(next);
  }

  function searchParams(resultKind: ResultKind | '', selectedArea = areaInput) {
    const next = new URLSearchParams();
    if (query) next.set('q', query);
    next.set('cidade', cityInput || 'todas');
    if (!cityInput && regionInput) next.set('regiao', regionInput);
    if (selectedArea) next.set('categoria', selectedArea);
    if (typeInput) next.set('tipo', typeInput);
    if (resultKind) next.set('resultado', resultKind);
    return next;
  }

  const selectedCity = cities.data?.find(item => item.id === queryCity);
  const selectedCategory = catalog.data?.find(item => item.id === queryArea);
  const locationLabel = selectedCity ? cityLabel(selectedCity) : queryRegion ? regionLabel(queryRegion)
    : queryCity !== 'todas' ? 'Cidade selecionada' : 'Todas as cidades';

  function turnPage(nextPage: number) {
    const next = editing ? searchParams(kind) : new URLSearchParams(params);
    if (nextPage > 1) next.set('pagina', String(nextPage));
    else next.delete('pagina');
    setParams(next);
  }
  return <div className="public-marketplace discovery-search">
    <PageHeader title="Buscar"><p>Encontre profissionais, empresas, serviços e produtos.</p></PageHeader>
    <form role="search" className="public-filters discovery-filters" onSubmit={event => {
      event.preventDefault();
      setParams(searchParams(kind));
    }}>
      <div className="form-field public-search-input">
        <label htmlFor="offers-query">O que você procura?</label>
        <div className="discovery-search-entry">
          <SearchSuggestionInput id="offers-query" value={term} onChange={setTerm}
            city={cityInput || 'todas'} region={regionInput} area={areaInput} kind={kind} providerType={typeInput}
            submitted={submitted} liveResults={shown ?? []} categories={catalog.data}
            placeholder="Nome, serviço ou categoria" />
          <button type="submit" className="button button--primary"><Search size={17} aria-hidden="true" />Pesquisar</button>
        </div>
      </div>
      <label className="form-field">Área
        <select name="area" value={areaInput} onChange={event => {
          setAreaInput(event.target.value);
          setParams(searchParams(kind, event.target.value));
        }}>
          <CategoryOptions catalog={catalog} selected={areaInput} emptyLabel="Todas" />
        </select>
      </label>
      <label className="form-field">Tipo de prestador
        <select name="tipo" value={typeInput} onChange={event => setTypeInput(event.target.value as typeof typeInput)}>
          <option value="">Todos</option>
          <option value="autonomo">Autônomos</option>
          <option value="empresa">Empresas</option>
        </select>
      </label>
      <CitySelect id="offers-city" label="Cidade atendida" stateLabel="Região de atendimento"
        cities={cities.data ?? []} value={cityInput} onChange={updateCity}
        region={regionInput} onRegionChange={next => { setRegionInput(next); setCityInput(''); }}
        emptyLabel="Todas as cidades" fallbackLabel="Cidade selecionada" />
      {catalog.error && <p role="status" className="field-help">Categorias indisponíveis. <button type="button" className="text-link" onClick={catalog.retry}>Recarregar categorias</button></p>}
      {cities.error && <p role="status" className="field-help">Cidades indisponíveis. <button type="button" className="text-link" onClick={cities.retry}>Recarregar cidades</button></p>}
    </form>
    <div className="discovery-refinements">
      <span><MapPin size={16} aria-hidden="true" />{locationLabel}</span>
      {selectedCategory && <span>{selectedCategory.name}</span>}
      {queryType && <span>{queryType === 'empresa' ? 'Empresas' : 'Autônomos'}</span>}
      {(submitted || area || type || city || region || kind) && <Link to="?cidade=todas">Limpar filtros</Link>}
    </div>
    {activities.length > 0 && <section aria-label="Subcategorias" className="search-activities">
      <h2>Subcategorias</h2>
      <ul>{activities.map(activity => {
        const next = new URLSearchParams(params);
        next.set('q', activity.name);
        next.set('resultado', 'service');
        next.delete('pagina');
        return <li key={activity.id}><Link to={`?${next}`} aria-current={submitted === activity.name && kind === 'service' ? 'true' : undefined}>
          {activity.name}
        </Link></li>;
      })}</ul>
    </section>}
    <nav className="offer-filter-tabs" aria-label="Tipos de resultado">
      {tabs.map(([id, label]) => <button key={id} type="button" aria-pressed={kind === id}
        onClick={() => setParams(searchParams(id))}>{label}</button>)}
    </nav>
    <section className="discovery-results" aria-labelledby="discovery-results-title">
      <h2 id="discovery-results-title">Resultados</h2>
      {!ready ? <p role="status">Digite pelo menos três caracteres para ver sugestões ou toque em Pesquisar.</p>
        : <QueryStatus {...state} loading={waiting || state.loading} />}
      {queryRegion && state.error && <p className="field-help">Tente selecionar uma cidade da região ou buscar em todas as cidades.</p>}
      {shown && !shown.length && <p className="discovery-empty" role="status">Nenhum resultado para estes filtros. Experimente outra cidade ou categoria.</p>}
      {!!shown?.length && <>
        <ul className="offer-search-results">
          {shown.slice(0, 20).map(result => {
            if (result.kind === 'provider') {
              const details = result.provider;
              return <ProviderCard key={`provider:${result.url}`} to={result.url} provider={{
                id: result.business_id ?? result.id, name: result.title, description: result.description,
                avatarPath: result.avatar_path ?? null, type: details?.type, specialty: details?.specialty ?? undefined,
                location: details?.city_name ? [details.city_name, details.city_state].filter(Boolean).join(', ') : undefined,
                whatsapp: details?.whatsapp, instagram: details?.instagram,
              }} />;
            }
            const card = result.service_card;
            const serviceStyle = result.kind === 'service' || (result.kind === 'project' && !!card);
            const pricingType = serviceStyle && result.price_amount_cents == null ? 'quote' : result.pricing_type;
            return <li key={`${result.kind}:${result.url}`} className={serviceStyle ? 'discovery-offer service-showcase-card' : 'discovery-offer'}>
              <div className="service-card-heading">
              <Link className="search-result-heading" aria-label={result.title} to={result.url}>
                <SearchResultAvatar result={result} defer />
                <div>
                  <span className="offer-kind">{kindLabel[result.kind]}</span>
                  <h3>{result.title}</h3>
                </div>
              </Link>
              {result.business_id && (card?.portfolio_path || card?.offer_path) && <Link to={result.url} className="service-card-thumbnail" aria-label={`Ver foto de ${result.title}`}>
                {card.portfolio_path
                  ? <PublicImage businessId={result.business_id} path={card.portfolio_path} alt="" defer />
                  : <OfferPhoto path={card.offer_path!} alt="" />}
              </Link>}
              </div>
              <p className="discovery-offer-author">{result.author}</p>
              {result.description && <p className="public-description-preview">{result.description}</p>}
              {pricingType && <strong className={serviceStyle ? `service-card-price${pricingType === 'quote' ? ' service-card-price--quote' : ''}` : undefined}>{formatPrice(pricingType, result.price_amount_cents)}</strong>}
              {card && result.business_id && <ServiceCardActions name={result.author} profile={card.profile_url}
                whatsapp={card.whatsapp} instagram={card.instagram}
                conversation={canContact(result.business_id) ? `/mensagens/iniciar/${result.business_id}` : undefined} />}
            </li>;
          })}
        </ul>
      </>}
      {shown && <Pagination page={queryPage} hasNext={shown.length > 20}
        onChange={turnPage} label="resultados" />}
    </section>
  </div>;
}
