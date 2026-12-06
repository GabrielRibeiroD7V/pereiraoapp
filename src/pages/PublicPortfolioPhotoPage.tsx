import {useCallback} from 'react';
import {Link,useParams} from 'react-router-dom';
import {WorkContactLinks, useWorkContactAccess} from '../posts/WorkContactLinks';
import {PageHeader} from '../components/PageHeader';
import {PublicImage} from '../marketplace/PublicImage';
import {useMarketplace} from '../marketplace/MarketplaceProvider';
import {QueryStatus} from '../marketplace/QueryStatus';
import {usePublicQuery} from '../marketplace/usePublicQuery';

export function PublicPortfolioPhotoPage(){
  const {slug='',photoId=''}=useParams();
  const repository=useMarketplace();
  const canContact=useWorkContactAccess();
  const loadProvider=useCallback((signal:AbortSignal)=>repository?repository.getProvider(slug,signal):Promise.resolve(null),[repository,slug]);
  const provider=usePublicQuery(slug,loadProvider);
  const loadPhoto=useCallback((signal:AbortSignal)=>repository&&provider.data?repository.getPhoto(provider.data.id,photoId,signal):Promise.resolve(null),[repository,provider.data?.id,photoId]);
  const photo=usePublicQuery(provider.data ? `${provider.data.id}:${photoId}` : '',loadPhoto);
  const profile=`/prestadores/${slug}`;
  const caption=photo.data?.caption?.trim();
  const service=photo.data?.serviceName?.trim();
  const title=caption || service || `Trabalho de ${provider.data?.name ?? 'profissional'}`;
  const differentService=caption && service && caption.localeCompare(service,'pt-BR',{sensitivity:'base'}) !== 0;
  return <article className="public-profile public-post-page">
    <Link className="back-link" to={profile}>Voltar ao perfil</Link>
    <QueryStatus {...provider}/>
    {provider.data && <><QueryStatus {...photo}/>{photo.data ? <div className="portfolio-photo-page">
      <header className="portfolio-photo-page__header"><Link to={profile}>{provider.data.name}</Link><span> · Portfólio</span></header>
      <div className="public-enlarged"><PublicImage businessId={provider.data.id} path={photo.data.storagePath} alt={photo.data.caption || 'Foto de trabalho'} /></div>
      <div className="portfolio-photo-page__body portfolio-work-info">
        <PageHeader title={title}/>
        {differentService && <p className="service-card-price service-card-price--quote">{service}</p>}
        <nav className="social-profile-actions" aria-label="Conheça o profissional">
          <Link className="button button--secondary" to={profile}>Ver perfil</Link>
          <Link className="button button--primary" to={`${profile}#servicos`}>Conferir serviços</Link>
        </nav>
        <WorkContactLinks name={provider.data.name} whatsapp={provider.data.whatsapp} instagram={provider.data.instagram}
          conversation={canContact(provider.data.id) ? `/mensagens/iniciar/${provider.data.id}` : undefined} />
      </div>
    </div> : !photo.loading&&!photo.error&&<p>Esta foto não está disponível publicamente.</p>}</>}
  </article>;
}
