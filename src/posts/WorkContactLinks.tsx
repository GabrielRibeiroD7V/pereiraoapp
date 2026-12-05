import { MessageCircle } from 'lucide-react';
import { useCallback } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import { useProfessionalRepository } from '../professional/ProfessionalProvider';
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

export function useWorkContactAccess() {
  const { session, loading } = useAuth();
  const professional = useProfessionalRepository();
  const userId = session?.user.id;
  const load = useCallback(async () => professional ? (await professional.listMine()).map(business => business.id) : null, [professional, userId]);
  const mine = usePublicQuery(userId ?? 'anonymous', load, false, 0, { enabled: Boolean(userId) });
  return (businessId: string) => !loading && (!userId || (!!mine.data && !mine.error && !mine.data.includes(businessId)));
}
