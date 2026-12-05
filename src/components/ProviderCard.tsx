import { ArrowUpRight, MapPin, UserRound } from 'lucide-react';
import { PostLink } from '../posts/PostLink';
import { ContactLinks } from '../marketplace/ContactLinks';
import { PublicImage } from '../marketplace/PublicImage';
import type { PublicProvider } from '../marketplace/types';

type CardProvider = Pick<PublicProvider, 'id' | 'name' | 'description' | 'avatarPath' | 'additionalSpecialties'> &
  Partial<Pick<PublicProvider, 'type' | 'specialty' | 'whatsapp' | 'instagram'>> & { location?: string };

export function ProviderCard({ provider, to }: { provider: CardProvider; to: string }) {
  return <li className="provider-card">
    <PostLink className="provider-item" to={to} aria-label={`Ver perfil de ${provider.name}`}>
      <span className="provider-item__avatar" aria-hidden="true">
        {provider.avatarPath ? <PublicImage businessId={provider.id} path={provider.avatarPath} alt="" avatar defer /> : <UserRound />}
      </span>
      <div className="provider-item__details">
        <h3>{provider.name}</h3>
        {(provider.specialty || provider.type) && <span className="provider-item__classification">
          {provider.specialty && <span className="provider-item__specialty">{provider.specialty}</span>}
          {provider.type && <span className="provider-item__type">{provider.type === 'empresa' ? 'Empresa' : 'Autônomo'}</span>}
        </span>}
        {provider.location && <span className="provider-item__location"><MapPin size={14} aria-hidden="true" />{provider.location}</span>}
        {!!provider.additionalSpecialties?.length && <span aria-label="Especialidades adicionais">
          {provider.additionalSpecialties.map(item => item.name).join(' · ')}
        </span>}
        {provider.description && <span className="public-description-preview">{provider.description}</span>}
        <span className="provider-item__profile-action">Ver perfil <ArrowUpRight size={15} aria-hidden="true" /></span>
      </div>
    </PostLink>
    <ContactLinks name={provider.name} whatsapp={provider.whatsapp ?? null} instagram={provider.instagram} compact />
  </li>;
}
