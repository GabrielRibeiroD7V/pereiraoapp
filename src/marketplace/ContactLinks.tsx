import type { ReactNode } from 'react';
import { InstagramIcon, WhatsappIcon } from '../components/ContactBrandIcons';
import { instagramLink, whatsappLink } from './validation';

export function ContactLinks({ name, whatsapp, instagram, compact = false, profile = false, extra }: {
  name: string; whatsapp: string | null; instagram?: string | null; compact?: boolean; profile?: boolean; extra?: ReactNode;
}) {
  const phone = whatsappLink(whatsapp, name), social = instagramLink(instagram ?? null);
  if (!phone && !social && !extra) return null;
  return <div className={profile ? 'public-contacts professional-profile-contacts' : compact ? 'public-contacts public-contacts--compact' : 'public-contacts'} data-extra-contact={profile && extra ? true : undefined}>
    {phone && <a className={profile ? 'button button--secondary' : compact ? 'contact-circle contact-circle--whatsapp' : 'button button--primary'} href={phone} aria-label={`WhatsApp de ${name} (abre em nova guia)`} target="_blank" rel="noopener noreferrer"><WhatsappIcon />{(profile || !compact) && 'WhatsApp'}</a>}
    {social && <a className={profile || !compact ? 'button button--secondary' : 'contact-circle contact-circle--instagram'} href={social} aria-label={`Instagram de ${name} (abre em nova guia)`} target="_blank" rel="noopener noreferrer"><InstagramIcon />{(profile || !compact) && 'Instagram'}</a>}
    {extra}
  </div>;
}
