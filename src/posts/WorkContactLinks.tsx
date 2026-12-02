import { MessageCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ContactLinks } from '../marketplace/ContactLinks';

export function WorkContactLinks({ name, whatsapp = null, instagram, conversation }: {
  name: string;
  whatsapp?: string | null;
  instagram?: string | null;
  conversation?: string;
}) {
  if (!whatsapp && !instagram && !conversation) return null;
  return <div className="work-contact-links">
    <ContactLinks name={name} whatsapp={whatsapp} instagram={instagram} compact />
    {conversation && <Link className="contact-circle work-contact-chat" to={conversation} aria-label="Conversar" title="Conversar pelo Pereirão">
      <MessageCircle size={16} aria-hidden="true" />
    </Link>}
  </div>;
}
