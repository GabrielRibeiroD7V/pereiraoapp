import{WorkingHoursDisplay}from'../hours/WorkingHours';
import {PresenceDetails} from '../businessPresence/PresenceSections';
import {usePresence} from '../businessPresence/PresenceProvider';
import {publicAddress} from '../businessPresence/model';
import {PublicLocationButton} from '../businessPresence/PublicLocationButton';
import {OffersSection} from '../offers/OfferViews';
import {offerKey, useProfileOffers} from '../offers/useProfileOffers';
import {PostBackLink,validPostOrigin} from '../posts/PostBackLink';
import {profileViews} from '../posts/postReturn';
import {ReportContent} from '../components/ReportContent';
import {useSectionAnchor} from '../hooks/useSectionAnchor';
import { PresentationIdentity } from '../presentation/PresentationIdentity';
import { usePresentation } from '../presentation/PresentationProvider';
import { PresentationSections } from '../presentation/PresentationSections';
import { useCallback, useState, useEffect } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { Flame, Package, Info, MessageCircle, UserRound, Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { useMarketplace } from '../marketplace/MarketplaceProvider';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import { PublicImage } from '../marketplace/PublicImage';
import { ClientProfileHeader, ProfileAttendance, clientBioExcerpt } from '../marketplace/ClientProfileHeader';
import { QueryStatus } from '../marketplace/QueryStatus';
import { Pagination } from '../marketplace/Pagination';
import { SectionTabs } from '../components/SectionTabs';
import { PageHeader } from '../components/PageHeader';
import { formatPrice } from '../work/validation';
import type { PublicPage, PublicPhoto, PublicProvider, PublicService } from '../marketplace/types';
import { SpecialtyBadges } from '../specialties/SpecialtyBadges';
import {PublishedWorks} from '../posts/PublishedWorks';

function PagedSection<T>({ title, load, render, empty, firstPage }: { title: string; load: (page: number, signal: AbortSignal) => Promise<PublicPage<T>>; render: (items: T[]) => ReactNode; empty: string; firstPage?: { data?: PublicPage<T> | null; loading: boolean; error?: boolean; retry: () => void } }) {
  const [page, setPage] = useState(1);
  const useFirstPage = page === 1 && !!firstPage;
  const fetchPage = useCallback((signal: AbortSignal) => useFirstPage ? Promise.resolve(null) : load(page, signal), [load, page, useFirstPage]);
  const pageState = usePublicQuery(`${title}:${page}`, fetchPage);
  const state = useFirstPage ? firstPage! : pageState;
  useSectionAnchor(title === 'Serviços e preços' && !!state.data);
  return <section id={title==='Serviços e preços'?'servicos':undefined} className="public-profile-section" aria-label={title}><h2>{title}</h2><QueryStatus {...state} />{state.data && <>{state.data.items.length ? render(state.data.items) : <p className="field-help">{empty}</p>}<Pagination page={page} hasNext={state.data.hasNext} onChange={setPage} label={title} /></>}</section>;
}

function PublicAttendance({ businessId, primaryCityId }: { businessId: string; primaryCityId: string }) {
  const repository = useMarketplace()!;
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => repository.getAreas(businessId, page, signal), [repository, businessId, page]);
  const state = usePublicQuery(`profile-areas:${businessId}:${page}`, load);
  return <ProfileAttendance primaryCityId={primaryCityId} cities={state.data?.items ?? []}>
    <QueryStatus {...state} />
    {state.data && !state.error && state.data.items.length === 0 && <p className="field-help">Consulte o prestador sobre as localidades atendidas.</p>}
    <Pagination page={page} hasNext={!state.error && !!state.data?.hasNext} onChange={setPage} label="cidades atendidas"
      buttonLabels={{ previous: 'Cidades anteriores', next: 'Mais cidades' }} />
  </ProfileAttendance>;
}

function ProfileContent({ provider }: { provider: PublicProvider }) {
  const offers = useProfileOffers(provider.id);
  const presence = usePresence(provider.id, false);
  const attendanceLocation = presence.data?.location;
  const address = publicAddress(attendanceLocation);
  const repository = useMarketplace()!;
  const location=useLocation(),viewKey=`${location.key}:public:${provider.id}`;
  const [tab,setTab]=useState(location.hash==='#servicos'?'servicos':location.hash==='#horarios'?'sobre':profileViews.get(viewKey)?.tab??'trabalhos');
  useEffect(()=>{profileViews.set(viewKey,{tab,page:1});},[viewKey,tab]);
  useEffect(()=>{if(location.hash==='#servicos')setTab('servicos');else if(location.hash==='#horarios')setTab('sobre');},[location.hash]);
  const presentation = usePresentation(provider.id, true);
  const services = useCallback((page: number, signal: AbortSignal) => repository.getServices(provider.id, page, signal), [repository, provider.id]);
  const photos = useCallback((page: number, signal: AbortSignal) => repository.getPhotos(provider.id, page, signal), [repository, provider.id]);
  const loadStats = useCallback((signal: AbortSignal) => repository.getProfileStats ? repository.getProfileStats(provider.id, signal) : Promise.resolve(null), [repository, provider.id]);
  const loadLegacyServices = useCallback((signal: AbortSignal) => offers.available ? Promise.resolve(null) : services(1, signal), [offers.available, services]);
  const stats = usePublicQuery(`profile-stats:${provider.id}`, loadStats);
  const counters = stats.error ? undefined : stats.data;
  const legacyServices = usePublicQuery(`profile-legacy-services:${provider.id}`, loadLegacyServices);
  const legacy = legacyServices.error ? undefined : legacyServices.data;
  const serviceCount = offers.available ? offers.services?.length : legacy?.total ?? (legacy && !legacy.hasNext ? legacy.items.length : undefined);
  const featuredServices = offers.available
    ? offers.services?.map(service => ({ id: offerKey(service), name: service.name }))
    : legacy?.items;
  return <>
    <ClientProfileHeader name={provider.name} city={provider.city}
      company={provider.type === 'empresa'} bio={provider.description ?? ''} headline={presentation.data.headline}
      primary={provider.categoryId ? { id: provider.categoryId, name: provider.specialty } : null}
      additional={provider.additionalSpecialties ?? []}
      metrics={{ publications: counters?.publications, services: serviceCount, cities: counters?.cities }}
      attendance={<PublicAttendance businessId={provider.id} primaryCityId={provider.city.id} />}
      avatar={provider.avatarPath ? <PublicImage businessId={provider.id} path={provider.avatarPath} alt="" avatar /> : <UserRound aria-hidden="true" />}
      menu={<ReportContent kind="business" id={provider.id}/>}
      conversation={<Link className="button button--primary" to={'/mensagens/iniciar/' + provider.id}><MessageCircle size={18} aria-hidden="true" />Conversar</Link>}
      whatsapp={provider.whatsapp} instagram={provider.instagram} onSelect={setTab}
      extraContact={address && attendanceLocation && <PublicLocationButton key={address} address={address} location={attendanceLocation} name={provider.name} />}
    />
    {presentation.error && <p role="status">Informações adicionais indisponíveis no momento.</p>}
    <SectionTabs variant="profile" label="Conteúdo do perfil" selectedId={tab} onSelect={setTab} sections={[
      { id: 'trabalhos', label: 'Trabalhos', icon: <Flame size={16} aria-hidden="true" />, content: <>
    <PublishedWorks key={provider.id} businessId={provider.id} provider={provider} coversOnly/>
    <PagedSection<PublicPhoto> title="Fotos de trabalhos" load={photos} empty="O prestador ainda não adicionou fotografias públicas." render={(items) => <ul className="public-gallery">{items.map((item) => <li key={item.id}><Link className="public-gallery-open" to={`/prestadores/${provider.slug}/fotos/${item.id}`} aria-label={`Abrir fotografia ${item.caption ?? 'do trabalho'}`}><PublicImage businessId={provider.id} path={item.storagePath} alt={item.caption ?? 'Trabalho do prestador'} /></Link>{item.caption && <p>{item.caption}</p>}</li>)}</ul>} />
      </> },
      {id:'servicos',label:'Serviços',icon:<Wrench size={16} aria-hidden="true" />,content:offers.available?<OffersSection business={provider.id} kind="service" state={offers.state} items={offers.services}/>:<PagedSection<PublicService> title="Serviços e preços" load={services} firstPage={{ ...legacyServices, data: legacy }} empty="Nenhum serviço disponível no momento." render={(items) => <ul className="public-services">{items.map((item) => <li key={item.id}><div><h3>{item.name}</h3>{item.description && <p>{item.description}</p>}</div><strong className="service-price">{formatPrice(item.pricing_type, item.price_amount_cents)}</strong></li>)}</ul>} />},
      ...(offers.available?[{id:'produtos',label: 'Produtos', icon: <Package size={16} aria-hidden="true" />,content:<OffersSection business={provider.id} kind="product" state={offers.state} items={offers.products}/>}]:[]),
      { id: 'sobre', label: 'Sobre', icon: <Info size={16} aria-hidden="true" />, content: <>
    <PresentationIdentity data={presentation.data} company={provider.type === 'empresa'} />
    <SpecialtyBadges primary={provider.categoryId ? { id: provider.categoryId, name: provider.specialty } : null} additional={provider.additionalSpecialties ?? []} />
    {provider.description && provider.description !== clientBioExcerpt(provider.description) && <p className="public-about">{provider.description}</p>}
    {!!featuredServices?.length && <div className="profile-featured-services" aria-label="Principais serviços"><strong>Principais serviços</strong><ul>{featuredServices.slice(0, 3).map(service => <li key={service.id}>{service.name}</li>)}</ul></div>}
    {tab==='sobre'&&<WorkingHoursDisplay businessId={provider.id} publicOnly/>}
    <PresenceDetails {...presence} company={provider.type === 'empresa'}/><PresentationSections data={presentation.data} company={provider.type === 'empresa'} />
    <a className="profile-area-link text-link" href="#atendimento">Consultar cidades atendidas</a>
      </> },
    ]} />
  </>;
}
export function PublicProviderPage() {
  const entry=useLocation();
  const { slug = '' } = useParams(), repository = useMarketplace();
  const load = useCallback((signal: AbortSignal) => repository ? repository.getProvider(slug, signal) : Promise.resolve(null), [repository, slug]);
  const state = usePublicQuery(`provider:${slug}`, load, true, 30_000);
  return <div className="public-profile client-profile-view">{validPostOrigin(entry.state?.postOrigin)?<PostBackLink fallback="/buscar"/>:<Link className="back-link" to="/buscar">Voltar à busca</Link>}
    {!repository ? <><PageHeader title="Perfil indisponível" /><p>Tente novamente em breve.</p></> : <><QueryStatus {...state} />{state.data ? <ProfileContent key={state.data.id} provider={state.data} /> : !state.loading && !state.error && <><PageHeader title="Perfil não encontrado" /><p>Este perfil não está disponível publicamente.</p></>}</>}
  </div>;
}
