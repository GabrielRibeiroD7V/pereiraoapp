import { ArrowRight, MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Specialty } from '../specialties/SpecialtyBadges';
import type { City } from '../types/domain';
import { ContactLinks } from './ContactLinks';

type ProfileMetrics = { publications?: number; services?: number; cities?: number };
type ProfileIdentity = {
  name: string;
  company: boolean;
  city?: City;
  avatar: ReactNode;
  headline?: string;
  bio: string;
  metrics: ProfileMetrics;
  attendance: ReactNode;
  whatsapp: string | null;
  instagram: string | null;
  menu?: ReactNode;
  extraContact?: ReactNode;
};

export function ProfessionalProfileHeader({
  name, company, city, avatar, headline, bio, metrics, attendance, whatsapp, instagram,
  menu, extraContact, actions, specialties, status, footer, embedded = false,
}: ProfileIdentity & {
  actions: ReactNode;
  specialties?: ReactNode;
  status?: ReactNode;
  footer?: ReactNode;
  embedded?: boolean;
}) {
  const Heading = embedded ? 'h2' : 'h1';
  const indicators = [
    { label: 'Publicações', value: metrics.publications },
    { label: 'Serviços', value: metrics.services },
    { label: 'Cidades', value: metrics.cities },
  ];
  return (
    <header className="professional-profile-header">
      {menu && <div className="profile-header-menu">{menu}</div>}
      <div className="professional-profile-identity" data-has-menu={menu ? true : undefined}>
        <div className="professional-profile-avatar">{avatar}</div>
        <div className="professional-profile-name">
          <Heading id={embedded ? undefined : 'page-title'} tabIndex={embedded ? undefined : -1}>{name}</Heading>
          <p>{company ? 'Empresa' : 'Profissional autônomo'}</p>
          {city && <p className="professional-profile-location"><MapPin size={15} aria-hidden="true" />{cityLabel(city)}</p>}
          {status}
        </div>
      </div>
      <dl className="professional-profile-metrics" aria-label="Indicadores do perfil">
        {indicators.map(({ label, value }) => (
          <div key={label}><dt>{label}</dt><dd aria-label={value === undefined ? 'Indisponível' : undefined}>{value ?? '—'}</dd></div>
        ))}
      </dl>
      {(specialties || headline || bio.trim()) && <div className="professional-profile-intro">
        {specialties}
        {headline && <p className="professional-profile-headline">{headline}</p>}
        {bio.trim() && <p className="public-about">{bio}</p>}
      </div>}
      {attendance}
      <div className="professional-profile-actions">{actions}</div>
      <ContactLinks profile name={name} whatsapp={whatsapp} instagram={instagram} extra={extraContact} />
      {footer}
    </header>
  );
}

function cityLabel(city: City) {
  return city.state ? `${city.name}/${city.state}` : city.name;
}

export function ProfileAttendance({ cities, primaryCityId, children }: {
  cities: readonly City[];
  primaryCityId?: string;
  children?: ReactNode;
}) {
  const distinct = new Map(cities.map(city => [city.id, city]));
  const primary = primaryCityId ? distinct.get(primaryCityId) : undefined;
  if (primary) distinct.delete(primary.id);
  const ordered = primary ? [primary, ...distinct.values()] : [...distinct.values()];
  return (
    <section id="atendimento" className="professional-profile-cities" aria-label="Área de atendimento">
      <h2>Cidades onde atende</h2>
      {ordered.length > 0 && <ul aria-label="Cidades atendidas">
        {ordered.map(city => <li key={city.id} className={city.id === primary?.id ? 'is-primary' : undefined}>
          {cityLabel(city)}{city.id === primary?.id && <span>Principal</span>}
        </li>)}
      </ul>}
      {children}
    </section>
  );
}

export function ClientProfileHeader({
  primary, additional, conversation, onSelect, previewNotice, ...identity
}: ProfileIdentity & {
  primary: Specialty | null;
  additional: readonly Specialty[];
  conversation: ReactNode;
  onSelect: (section: 'servicos') => void;
  previewNotice?: ReactNode;
}) {
  const specialties = [
    ...(primary ? [primary] : []),
    ...additional.filter(item => item.id !== primary?.id).slice(0, primary ? 1 : 2),
  ];
  return <ProfessionalProfileHeader {...identity} bio={clientBioExcerpt(identity.bio)}
    specialties={specialties.length > 0 ? <ul className="client-profile-specialties" aria-label="Categorias em destaque">
      {specialties.map(item => <li key={item.id}>{item.name}</li>)}
    </ul> : undefined}
    actions={<>
      {conversation}
      <button type="button" className="button button--secondary" onClick={event => {
        const root = event.currentTarget.closest('.client-profile-view');
        onSelect('servicos');
        requestAnimationFrame(() => {
          (root?.querySelector('#servicos') ?? root?.querySelector('[role=tabpanel]:not([hidden])'))?.scrollIntoView?.({ block: 'start' });
        });
      }}>Ver serviços <ArrowRight size={16} aria-hidden="true" /></button>
    </>}
    footer={previewNotice && <details className="client-preview-notice">
      <summary>Prévia para cliente</summary>
      {previewNotice}
    </details>}
  />;
}

export function clientBioExcerpt(bio: string) {
  const compact = bio.trim().replace(/\s+/g, ' ');
  return compact.length > 125 ? compact.slice(0, 125).replace(/\s+\S*$/, '').trimEnd() + '…' : compact;
}
