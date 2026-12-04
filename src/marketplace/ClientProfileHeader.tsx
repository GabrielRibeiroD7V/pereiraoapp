import { ArrowRight, MapPin } from 'lucide-react';
import type { City } from '../types/domain';
import type { ReactNode } from 'react';
import type { Specialty } from '../specialties/SpecialtyBadges';
import { ContactLinks } from './ContactLinks';

export function clientBioExcerpt(bio: string) {
  const compact = bio.trim().replace(/\s+/g, ' ');
  return compact.length > 125 ? compact.slice(0, 125).replace(/\s+\S*$/, '').trimEnd() + '…' : compact;
}

export function ClientProfileHeader({
  name, city, company, avatar, headline, bio, primary, additional, primaryCity, attendedCities, moreCities,
  whatsapp, instagram, conversation, menu, onSelect, previewNotice,
}: {
  name: string;
  city: string;
  company: boolean;
  avatar: ReactNode;
  headline?: string;
  bio: string;
  primary: Specialty | null;
  additional: readonly Specialty[];
  primaryCity: City | undefined;
  attendedCities: readonly City[];
  moreCities?: boolean;
  whatsapp: string | null;
  instagram: string | null;
  conversation: ReactNode;
  menu?: ReactNode;
  onSelect: (section: 'servicos' | 'sobre') => void;
  previewNotice?: ReactNode;
}) {
  const specialties = [
    ...(primary ? [primary] : []),
    ...additional.filter(item => item.id !== primary?.id).slice(0, primary ? 1 : 2),
  ];
  const cities = [
    ...(primaryCity ? [primaryCity] : []),
    ...attendedCities.filter(item => item.id !== primaryCity?.id),
  ];
  const excerpt = clientBioExcerpt(bio);

  function showSection(button: HTMLButtonElement, section: 'servicos' | 'sobre') {
    const root = button.closest('.client-profile-view');
    onSelect(section);
    requestAnimationFrame(() => {
      const target = root?.querySelector(section === 'sobre' ? '#atendimento' : '#servicos');
      (target ?? root?.querySelector('[role=tabpanel]:not([hidden])'))?.scrollIntoView?.({ block: 'start' });
    });
  }

  return <header className="client-profile-header">
    {menu && <div className="profile-header-menu">{menu}</div>}
    <div className="client-profile-identity">
      <div className="client-profile-avatar">{avatar}</div>
      <div>
        <h1 id="page-title" tabIndex={-1}>{name}</h1>
        <p>{company ? 'Empresa' : 'Profissional autônomo'}{city && ' · ' + city}</p>
      </div>
    </div>
    {specialties.length > 0 && <ul className="client-profile-specialties" aria-label="Categorias em destaque">
      {specialties.map(item => <li key={item.id}>{item.name}</li>)}
    </ul>}
    {(headline || excerpt) && <div className="client-profile-intro">
      {headline && <p className="client-profile-headline">{headline}</p>}
      {excerpt && <p>{excerpt}</p>}
    </div>}
    <div className="client-profile-contacts">
      {conversation}
      <ContactLinks compact prominentWhatsapp name={name} whatsapp={whatsapp} instagram={instagram} />
    </div>
    {cities.length > 0 && <div className="client-profile-cities">
      <p><MapPin size={15} aria-hidden="true" />Atende em</p>
      <ul aria-label="Cidades atendidas">
        {cities.map((item, index) => <li key={item.id} className={index === 0 ? 'is-primary' : undefined}>
          {item.name}{item.state && '/' + item.state}{index === 0 && <span>Principal</span>}
        </li>)}
      </ul>
      {moreCities && <button type="button" className="button button--secondary" onClick={event => showSection(event.currentTarget, 'sobre')}>Mais cidades</button>}
    </div>}
    <div className="client-profile-shortcuts">
      <button type="button" className="button button--secondary" onClick={event => showSection(event.currentTarget, 'servicos')}>
        Ver serviços <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
    {previewNotice && <details className="client-preview-notice">
      <summary>Prévia para cliente</summary>
      {previewNotice}
    </details>}
  </header>;
}
