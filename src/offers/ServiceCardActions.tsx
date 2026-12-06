import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { WorkContactLinks } from '../posts/WorkContactLinks';

export function ServiceCardActions({ name, whatsapp, instagram, conversation, profile, label = 'Ver perfil' }: {
  name: string;
  whatsapp?: string | null;
  instagram?: string | null;
  conversation?: string;
  profile: string;
  label?: string;
}) {
  return <div className="service-card-actions">
    <WorkContactLinks name={name} whatsapp={whatsapp} instagram={instagram} conversation={conversation} />
    <Link to={profile} className="button button--secondary service-card-profile">
      {label} <ArrowUpRight size={15} aria-hidden="true" />
    </Link>
  </div>;
}
