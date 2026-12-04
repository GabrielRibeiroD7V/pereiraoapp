import type { ReactNode } from 'react';
import type { Specialty } from '../specialties/SpecialtyBadges';
import { ContactLinks } from './ContactLinks';

export function clientBioExcerpt(bio: string) {
  const compact = bio.trim().replace(/\s+/g, ' ');
  return compact.length > 125 ? compact.slice(0, 125).replace(/\s+\S*$/, '').trimEnd() + '…' : compact;
}

export function ClientProfileHeader({
  name, city, company, avatar, headline, bio, primary, additional, cityCount,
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
  cityCount?: number;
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
  const excerpt = clientBioExcerpt(bio);

  function showSection(button: HTMLButtonElement, section: 'servicos' | 'sobre') {
    const root = button.closest('.client-profile-view');
    const target = root?.querySelector(section === 'sobre' ? '#atendimento' : '#servicos');
    onSelect(section);
    if (target) requestAnimationFrame(() => target.scrollIntoView?.({ block: 'start' }));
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
    <div className="client-profile-shortcuts">
      <button type="button" className="text-link" onClick={event => showSection(event.currentTarget, 'sobre')}>
        {cityCount ? (cityCount === 1 ? 'Atende em 1 cidade' : 'Atende em ' + cityCount + ' cidades') + ' · ' : ''}Ver cidades
      </button>
      <button type="button" className="text-link" onClick={event => showSection(event.currentTarget, 'servicos')}>Ver serviços</button>
    </div>
    {previewNotice && <details className="client-preview-notice">
      <summary>Prévia para cliente</summary>
      {previewNotice}
    </details>}
  </header>;
}
