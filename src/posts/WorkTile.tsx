import type { ReactNode } from 'react';
import { Image } from 'lucide-react';
import { PostLink } from './PostLink';
import { WorkCaption } from './WorkCaption';

export function WorkTile({ to, title, description, media, photoCount, contact, actions, managedStatus }: {
  to: string;
  title: string;
  description: string;
  media?: ReactNode;
  photoCount: number;
  contact?: ReactNode;
  actions?: ReactNode;
  managedStatus?: string;
}) {
  const linkLabel = title.trim() ? `Abrir trabalho ${title}` : 'Abrir trabalho';
  return <article className="published-work-tile">
    <PostLink className="published-work-tile__media" to={to} aria-label={managedStatus ? linkLabel.replace('trabalho', 'publicação') : linkLabel}>
      {media ?? <span className="published-work-tile__empty"><Image size={24} aria-hidden="true"/><span>Sem foto</span></span>}
      {photoCount > 1 && <span className="published-work-tile__count" aria-hidden="true">{photoCount} fotos</span>}
    </PostLink>
    <div className="published-work-tile__info">
      {title.trim() && <h3><PostLink to={to}>{title}</PostLink></h3>}
      <WorkCaption title={title} description={description}/>
      {managedStatus && <small className="published-work-tile__status">{managedStatus}</small>}
      {contact}
      {actions}
    </div>
  </article>;
}
