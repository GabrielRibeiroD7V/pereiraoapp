import { WorkContactLinks } from '../posts/WorkContactLinks';
import { WorkTile } from '../posts/WorkTile';
import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import{WorkingHoursDisplay}from'../hours/WorkingHours';
import { PresenceDetails } from '../businessPresence/PresenceSections';
import { usePresence } from '../businessPresence/PresenceProvider';
import { PublicLocationButton } from '../businessPresence/PublicLocationButton';
import { publicAddress } from '../businessPresence/model';
import {OffersSection} from '../offers/OfferViews';
import {offerKey, useProfileOffers} from '../offers/useProfileOffers';
import {OwnerPublication} from '../professional/OwnerPublication';
import {profileViews} from '../posts/postReturn';
import {postVisibility} from '../posts/PostContent';
import {useSectionAnchor} from '../hooks/useSectionAnchor';
import {useReturnRevision} from '../hooks/useReturnRevision';
import { publishPortfolioToFeed, publishWorkService } from '../work/publishWorkService';
import {WorkPhotoDetail} from '../work/WorkPhotoDetail';
import {PhotoEditor} from '../work/PhotoEditor';
import { usePostCreation } from '../posts/usePostCreation';
import { PresentationIdentity } from '../presentation/PresentationIdentity';
import { BusinessStatus } from '../components/BusinessStatus';
import { Ellipsis, Flame, Package, Info, Wrench, PencilLine, Trash2, Images, Plus, MapPin } from 'lucide-react';
import { ClientProfileHeader, ProfessionalProfileHeader, ProfileAttendance, clientBioExcerpt } from '../marketplace/ClientProfileHeader';
import { MessageCircle } from 'lucide-react';
import { usePresentation } from '../presentation/PresentationProvider';
import { PresentationSections } from '../presentation/PresentationSections';
import { effectiveAvatarPath } from '../lib/mediaPath';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ProfilePhotoPicker } from '../work/ProfilePhotoPicker';
import { ManagedBusinessAvatar } from '../work/ManagedBusinessAvatar';
import { SectionTabs } from '../components/SectionTabs';
import { Modal } from '../components/Modal';
import { SpecialtyBadges } from '../specialties/SpecialtyBadges';
import { useProfessionalRepository } from '../professional/ProfessionalProvider';
import { professionalError } from '../professional/validation';
import { useWorkRepository } from '../work/WorkProvider';
import { PortfolioPhoto } from '../work/PortfolioPhoto';
import { formatPrice, workError } from '../work/validation';
import { usePosts } from '../posts/PostsProvider';
import type { ManagedPost } from '../posts/types';
import { ManagedPhoto } from '../posts/ManagedPhoto';
import { useAuth } from '../auth/AuthProvider';
import type { EditableBusiness, ProfessionalCatalog } from '../professional/types';
import type { PortfolioRow, ServiceRow } from '../lib/database.types';

type ProfilePreviewCache = {
  business: EditableBusiness;
  catalog: ProfessionalCatalog;
  services: ServiceRow[] | null;
  photos: PortfolioRow[];
  posts: ManagedPost[];
  postsHaveNext: boolean;
  postsTotal?: number;
};
const profilePreviewCaches = new WeakMap<object, Map<string, ProfilePreviewCache>>();
function profileCacheFor(repository: object | null) {
  if(!repository)return null;
  let cache=profilePreviewCaches.get(repository);
  if(!cache){cache=new Map();profilePreviewCaches.set(repository,cache);}
  return cache;
}

export function ProfilePreviewPage({ businessIdOverride, embedded = false, readOnly = false }: { businessIdOverride?: string; embedded?: boolean; readOnly?: boolean } = {}) {
  const { businessId: routeBusinessId = '' } = useParams();
  const businessId = businessIdOverride ?? routeBusinessId;
  const location = useLocation();
  const viewKey=`${location.key}:${businessId}:${readOnly}`;
  const previousView=profileViews.get(viewKey);
  const resume=useReturnRevision(), lastBusiness=useRef(businessId);
  const [postRefresh,setPostRefresh]=useState(0);
  const [contentSection,setContentSection]=useState(location.hash==='#servicos'?'servicos':location.hash==='#horarios'?'sobre':previousView?.tab==='feed'?'trabalhos':previousView?.tab ?? 'trabalhos');
  useEffect(()=>{if(location.hash==='#servicos')setContentSection('servicos');else if(location.hash==='#horarios')setContentSection('sobre');},[location.hash]);
  const [adding, setAdding] = useState(false);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [postPage, setPostPage] = useState(previousView?.page ?? 1);
  const professional = useProfessionalRepository();
  const {session}=useAuth();
  const previewCache=profileCacheFor(professional);
  const cachedPreview = previewCache?.get(`${session?.user.id??'anonymous'}:${businessId}:${previousView?.page ?? 1}`);
  const [postsHaveNext, setPostsHaveNext] = useState(cachedPreview?.postsHaveNext ?? false);
  const [postsTotal, setPostsTotal] = useState<number | undefined>(cachedPreview?.postsTotal);
  const [postsError, setPostsError] = useState(false);
  useEffect(()=>{profileViews.set(viewKey,{tab:contentSection,page:postPage});if(profileViews.size>40)profileViews.delete(profileViews.keys().next().value!);},[viewKey,contentSection,postPage]);
  const presentation = usePresentation(businessId);
  const work = useWorkRepository();
  const { managed: postsRepository } = usePosts();
  const [posts, setPosts] = useState<ManagedPost[]>(cachedPreview?.posts ?? []);
  const [business, setBusiness] = useState<EditableBusiness | null>(cachedPreview?.business ?? null);
  const [catalog, setCatalog] = useState<ProfessionalCatalog | null>(cachedPreview?.catalog ?? null);
  const [serviceRows, setServices] = useState<ServiceRow[] | null>(cachedPreview?.services ?? null);
  const services = serviceRows ?? [];
  const [photos, setPhotos] = useState<PortfolioRow[]>(cachedPreview?.photos ?? []);
  const [enlarged, setEnlarged] = useState<{id:string;url:string} | null>(null);
  const [editingPhoto,setEditingPhoto]=useState<PortfolioRow|null>(null);
  const [deletingPhoto,setDeletingPhoto]=useState<PortfolioRow|null>(null);
  const [deletePending,setDeletePending]=useState(false);
  const [deleteError,setDeleteError]=useState('');
  const deleteBusy=useRef(false);
  const [loading, setLoading] = useState(!cachedPreview);
  const [error, setError] = useState('');
  const [contentError, setContentError] = useState(false);
  const [catalogError, setCatalogError] = useState(false);
  useSectionAnchor(!loading && !!business);
  const creator=usePostCreation(businessId,()=>setAdding(false),()=>{setPostPage(1);setPostRefresh(n=>n+1);},business?.input.name);
  useEffect(() => {
    let live = true;
    const cacheKey=`${session?.user.id??'anonymous'}:${businessId}:${postPage}`,cached=previewCache?.get(cacheKey);
    setLoading(!cached); setError(''); setContentError(false); setCatalogError(false); setPostsError(false);
    if(cached){setBusiness(cached.business);setCatalog(cached.catalog);setPosts(cached.posts);setPostsHaveNext(cached.postsHaveNext);setPostsTotal(cached.postsTotal);setPhotos(cached.photos);setServices(cached.services);}
    if(lastBusiness.current!==businessId){lastBusiness.current=businessId;setEnlarged(null);if(!cached){setBusiness(null);setCatalog(null);setPosts([]);setPostsTotal(undefined);setPhotos([]);setServices(null);}setPostPage(1);}
    if (!professional) { setLoading(false); return; }
    void (async()=>{
      let nextBusiness=cached?.business,nextCatalog=cached?.catalog;
      let nextServices=cached?.services??null,nextPhotos=cached?.photos??[],nextPosts=cached?.posts??[],nextPostsHaveNext=cached?.postsHaveNext??false,nextPostsTotal=cached?.postsTotal;
      const businessTask=professional.getEditable(businessId).then(result=>{
        nextBusiness=result;
        if(live){setBusiness(result);setLoading(false);}
      });
      const catalogTask=professional.getCatalog().then(options=>{
        nextCatalog=options;
        if(live)setCatalog(options);
      }).catch(()=>{if(live)setCatalogError(true);});
      const workTask=work?work.list(businessId).then(content=>{
        nextServices=content.services;nextPhotos=content.photos.filter(photo=>photo.media_state==='ready');
        if(live){setServices(nextServices);setPhotos(nextPhotos);}
      }).catch(()=>{nextServices=null;if(live){setServices(null);setContentError(true);}}):Promise.resolve().then(()=>{if(live)setContentError(true);});
      const postsTask=postsRepository?postsRepository.load(businessId,postPage).then(page=>{
        nextPosts=page.posts.items;nextPostsHaveNext=page.posts.hasNext;nextPostsTotal=page.posts.publishedTotal;
        if(live){setPosts(nextPosts);setPostsHaveNext(nextPostsHaveNext);setPostsTotal(nextPostsTotal);}
      }).catch(()=>{if(live)setPostsError(true);}):Promise.resolve();
      await Promise.all([businessTask,catalogTask,workTask,postsTask]);
      if(!live||!nextBusiness||!nextCatalog)return;
      previewCache?.set(cacheKey,{business:nextBusiness,catalog:nextCatalog,services:nextServices,photos:nextPhotos,posts:nextPosts,postsHaveNext:nextPostsHaveNext,postsTotal:nextPostsTotal});
      if(previewCache&&previewCache.size>30)previewCache.delete(previewCache.keys().next().value!);
    })().catch((cause: unknown) => { if (live) setError(professionalError(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [professional, work, postsRepository, businessId, readOnly,postRefresh,resume,postPage,session?.user.id,previewCache]);
  async function removePortfolioPhoto(){
    if(!deletingPhoto||!work||deleteBusy.current)return;
    deleteBusy.current=true;setDeletePending(true);setDeleteError('');
    try{
      if(business?.business.avatar_path===deletingPhoto.storage_path) await work.removeProfilePhoto(businessId,business.business.avatar_path,true);
      await work.deletePhoto(businessId,deletingPhoto.id);
      setPhotos(previous=>previous.filter(photo=>photo.id!==deletingPhoto.id));
      setEnlarged(null);setDeletingPhoto(null);setPostRefresh(n=>n+1);
    }catch(cause){setDeleteError(workError(cause));}
    finally{deleteBusy.current=false;setDeletePending(false);}
  }
  const selectedPhoto=photos.find(p=>p.id===enlarged?.id);
  const currentBusiness = business?.business.id === businessId ? business : null;
  const isPublished = currentBusiness?.business.status === 'published';
  const presence = usePresence(currentBusiness?.business.id ?? '', true);
  const attendanceLocation = presence.data?.location;
  const address = isPublished ? publicAddress(attendanceLocation) : null;
  const profileOffers = useProfileOffers(currentBusiness ? businessId : '', !isPublished);
  const privateOffers = useProfileOffers(isPublished ? businessId : '', true);
  const productOffers = isPublished ? privateOffers : profileOffers;
  const offers = profileOffers.available;
  const activeServices=services.filter(service=>service.active);
  const serviceCount = offers ? profileOffers.services?.length : serviceRows ? activeServices.length : undefined;
  const featuredServices = offers
    ? profileOffers.services?.map(service => ({ id: offerKey(service), name: service.name }))
    : activeServices;
  const info = currentBusiness?.input;
  const locationButton = address && attendanceLocation && info
    ? <PublicLocationButton key={address} name={info.name} address={address} location={attendanceLocation} />
    : null;
  const locationAction = locationButton ?? <Link className="button button--secondary"
    to={`/conta/profissional/${businessId}/equipe-localizacao`}>
    <MapPin aria-hidden="true" />Configurar localização
  </Link>;
  const category = catalog?.categories.find(item => item.id === info?.categoryId);
  const city = catalog?.cities.find(item => item.id === info?.cityId);
  const areaCityIds = new Set(info?.areaCityIds);
  const attendedCities = (catalog?.cities.filter(item => areaCityIds.has(item.id)) ?? [])
    .map(item => ({ id: item.id, name: item.name, state: item.state_code }));
  const cityDetails = city && { id: city.id, name: city.name, state: city.state_code };
  const attendance = <ProfileAttendance cities={attendedCities} primaryCityId={info?.cityId}>
    {catalogError && <p role="status">Não foi possível carregar os nomes das cidades.</p>}
    {!catalogError && !catalog && <p role="status">Carregando cidades de atendimento…</p>}
    {catalog && !areaCityIds.size && <p>Locais não informados.</p>}
    {catalog && areaCityIds.size > attendedCities.length && <p>Algumas cidades cadastradas estão indisponíveis no catálogo.</p>}
  </ProfileAttendance>;
  const metrics = { publications: postsError ? undefined : postsTotal, services: serviceCount, cities: areaCityIds.size };
  const additional = catalog?.categories.filter(item => info?.additionalCategoryIds.includes(item.id)) ?? [];
  const publicationControls = !readOnly && currentBusiness && professional?.publication && <OwnerPublication
    business={currentBusiness.business} repository={professional} onChanged={() => setPostRefresh(n => n + 1)}
  />;
  const postPath=(post:ManagedPost)=>`/conta/profissional/${businessId}/${readOnly?'previa/':''}publicacoes/${post.id}`;
  const postPaging = <>{postsError && <p role="alert">Não foi possível carregar as publicações. <button type="button" className="text-link" onClick={()=>setPostRefresh(n=>n+1)}>Tentar novamente</button></p>}
    {(postPage>1||postsHaveNext)&&<div className="work-actions"><button type="button" className="button button--secondary" disabled={loading||postPage===1} onClick={()=>setPostPage(n=>n-1)}>Publicações anteriores</button><span>Página {postPage}</span><button type="button" className="button button--secondary" disabled={loading||!postsHaveNext} onClick={()=>setPostPage(n=>n+1)}>Mais publicações</button></div>}</>;
  return <div className={"public-profile profile-preview" + (readOnly ? " client-profile-view" : "")}>
    {!embedded && <Link className="back-link" state={{ businessId }} to={readOnly ? `/conta/profissional/${businessId}/perfil` : "/conta"}>{readOnly ? 'Voltar ao perfil' : 'Voltar à Conta'}</Link>}
    {location.state?.saved && <p role="status" className="form-notice">Perfil salvo. Seu status de publicação não mudou.</p>}
    {loading && <p role="status">Carregando prévia…</p>}
    {!professional && <p role="status">Prévia indisponível neste momento.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {business && info && <>
      {readOnly ? <ClientProfileHeader
        name={info.name} city={cityDetails} company={info.type === 'empresa'}
        bio={info.description} headline={presentation.data.headline}
        primary={category ?? null} additional={additional} metrics={metrics} attendance={attendance}
        avatar={<ManagedBusinessAvatar path={effectiveAvatarPath(business.business)} />}
        conversation={<button type="button" className="button button--primary" disabled><MessageCircle size={18} aria-hidden="true" />Conversar</button>}
        whatsapp={info.whatsapp || null} instagram={info.instagram || null} extraContact={locationButton} onSelect={setContentSection}
        previewNotice={<p className="field-help">{isPublished ? 'Perfil publicado. Você está vendo sua própria versão.' : 'Rascunho privado. Só você pode ver este perfil.'} Mensagens ficam disponíveis aos visitantes após a publicação.</p>}
      /> : <ProfessionalProfileHeader
        name={info.name} city={cityDetails} company={info.type === 'empresa'}
        bio={info.description} headline={presentation.data.headline} metrics={metrics} attendance={attendance}
        embedded={embedded} status={<BusinessStatus status={business.business.status} />}
        specialties={category || additional.length || presentation.data.profession || presentation.data.linkedin_url ? <>
          {(category || additional.length > 0) && <SpecialtyBadges primary={category ?? null} additional={additional} />}
          <PresentationIdentity data={presentation.data} company={info.type === 'empresa'} />
        </> : undefined}
        avatar={work ? <ProfilePhotoPicker actionLabel={null} key={businessId} businessId={businessId}
          path={effectiveAvatarPath(business.business)} repository={work}
          onSaved={path => setBusiness(current => current?.business.id === businessId ? { ...current, business: { ...current.business, profile_avatar_path: path } } : current)}
        /> : <ManagedBusinessAvatar path={effectiveAvatarPath(business.business)} />}
        menu={!embedded && <details className="owner-settings">
          <summary aria-label="Opções da conta"><Ellipsis aria-hidden="true" /></summary>
          <nav aria-label="Opções privadas"><Link to="/conta/dados">Dados da conta</Link><Link to="/conta/seguranca">Segurança e acesso</Link><Link to="/conta">Trocar perfil ou sair</Link></nav>
        </details>}
        actions={<>
          <Link className="button button--primary" to={`/conta/profissional/${businessId}/editar`}>Editar perfil</Link>
          <Link className="button button--secondary" to={`/conta/profissional/${businessId}/previa`}>Ver como cliente</Link>
          {!isPublished && publicationControls}
        </>}
        whatsapp={info.whatsapp || null} instagram={info.instagram || null} extraContact={locationAction}
        footer={<>
          {isPublished && publicationControls}
          {location.state?.published && <p className="form-notice" role="status">Seu perfil foi publicado.</p>}
        </>}
      />}
      {contentError && <p className="field-help" role="status">Serviços e fotografias indisponíveis nesta prévia. Seus dados de perfil continuam visíveis.</p>}
      {presentation.error && <p role="status">Informações adicionais indisponíveis no momento.</p>}
      <SectionTabs variant="profile" label="Conteúdo do perfil" selectedId={contentSection} onSelect={setContentSection} sections={[{ id: 'trabalhos', label: 'Trabalhos', icon: <Flame size={16} aria-hidden="true" />, content: <section className="public-profile-section" aria-label="Trabalhos"><h2 className={readOnly ? "visually-hidden" : undefined}>Trabalhos</h2>{!readOnly && <p className="field-help">Publicações e fotos do seu portfólio reunidas no mesmo lugar.</p>}
        {!readOnly&&<div className="profile-manage-toolbar"><button type="button" className="button button--secondary profile-manage-link" aria-haspopup="dialog" onClick={() => setAdding(true)}><Plus size={17} aria-hidden="true" />Adicionar</button><Link className="button button--secondary profile-manage-link" to={`/conta/profissional/${businessId}/publicacoes`}><PencilLine size={17} aria-hidden="true"/>Gerenciar publicações</Link><Link className="button button--secondary profile-manage-link" to={`/conta/profissional/${businessId}/trabalhos`}><Images size={17} aria-hidden="true"/>Gerenciar fotos</Link></div>}
        <h3 className="profile-work-heading">Publicações</h3>
        {posts.length ? <ul className="profile-post-grid">{posts.map(post => {
          const photos = post.images.filter(image => image.mediaState !== 'pending');
          return <li key={post.id}><WorkTile to={postPath(post)} title={post.title} description={post.description}
            media={photos[0] && <ManagedPhoto businessId={businessId} photo={photos[0]}/>}
            photoCount={photos.length} managedStatus={postVisibility(post.status)}
            contact={post.status === 'published' && business.business.status === 'published' &&
              <WorkContactLinks name={info.name} whatsapp={info.whatsapp} instagram={info.instagram}/>}
            actions={!readOnly && <Link className="profile-post-quick-manage" to={postPath(post)}
              aria-label={`Gerenciar publicação ${post.title}`}><Ellipsis size={18} aria-hidden="true"/>Gerenciar</Link>}/>
          </li>;
        })}</ul> : !postsError && <p className="field-help">Nenhuma publicação salva. Fotos de trabalho continuam no portfólio abaixo.</p>}
        {postPaging}
        <h3 className="profile-work-heading">Fotos de trabalhos</h3>
        {!readOnly&&<p className="field-help">As fotos do portfólio são independentes das publicações. Excluir um post não remove estas fotos.</p>}
        {photos.length && work ? <ul className="portfolio-grid social-preview-grid profile-manage-photos">{photos.map(photo => <li key={photo.id}><PortfolioPhoto item={photo} repository={work} onOpen={url=>setEnlarged({id:photo.id,url})} />{photo.caption && <div className="portfolio-copy"><p>{photo.caption}</p></div>}{!readOnly&&<details className="profile-photo-menu"><summary aria-label={`Opções da fotografia ${photo.caption||'sem legenda'}`}><Ellipsis size={19} aria-hidden="true"/></summary><div className="profile-photo-menu__actions"><button type="button" aria-label={`Editar fotografia ${photo.caption||'sem legenda'}`} onClick={()=>setEditingPhoto(photo)}><PencilLine size={15} aria-hidden="true"/>Editar</button><button type="button" className="is-delete" aria-label={`Excluir fotografia ${photo.caption||'sem legenda'}`} onClick={()=>{setDeleteError('');setDeletingPhoto(photo);}}><Trash2 size={15} aria-hidden="true"/>Excluir</button></div></details>}</li>)}</ul> : <p className="field-help">Nenhuma fotografia cadastrada. Adicione fotografias de trabalhos pela área de edição.</p>}</section> }, {id:'servicos',label:'Serviços',icon:<Wrench size={16} aria-hidden="true" />,content:offers?<OffersSection business={businessId} kind="service" state={profileOffers.state} items={profileOffers.services} privateView manage={!readOnly}/>:<section id="servicos" className="public-profile-section" aria-label="Serviços e preços"><div className="work-toolbar"><h2>Serviços e preços</h2>{!readOnly && <Link className="button button--secondary" to={`/conta/profissional/${businessId}/servicos?acao=novo`}>Adicionar serviço</Link>}</div><p className="field-help">Valores dos serviços oferecidos pelo profissional.</p>{activeServices.length ? <ul className="public-services">{activeServices.map(service => <li key={service.id}><div><h3>{service.name}</h3>{service.description && <p>{service.description}</p>}</div><strong className="service-price">{formatPrice(service.pricing_type, service.price_amount_cents)}</strong></li>)}</ul> : <p className="field-help">Nenhum serviço cadastrado.</p>}{!readOnly && <Link className="button button--secondary profile-related-action" to={`/conta/profissional/${businessId}/servicos`}>Gerenciar serviços</Link>}</section> }, ...(offers?[{id:'produtos',label: 'Produtos', icon: <Package size={16} aria-hidden="true" />,content:<OffersSection business={businessId} kind="product" state={productOffers.state} items={productOffers.products} privateView manage={!readOnly}/>}]:[]), { id: 'sobre', label: 'Sobre', icon: <Info size={16} aria-hidden="true" />, content: <section className="public-profile-section" aria-label="Contato e cidades atendidas"><h2>Contato e cidades atendidas</h2>
        <>
          {readOnly && <PresentationIdentity data={presentation.data} company={info.type === 'empresa'} />}
          {readOnly && <SpecialtyBadges primary={category ?? null} additional={additional} />}
          {readOnly && info.description && info.description !== clientBioExcerpt(info.description) && <p className="public-about">{info.description}</p>}
          {!!featuredServices?.length && <div className="profile-featured-services" aria-label="Principais serviços"><strong>Principais serviços</strong><ul>{featuredServices.slice(0,3).map(service=><li key={service.id}>{service.name}</li>)}</ul></div>}
        </>{contentSection==='sobre'&&<WorkingHoursDisplay businessId={businessId}/>}<PresenceDetails {...presence} company={info.type === 'empresa'} owner/><PresentationSections data={presentation.data} company={info.type === 'empresa'} /><p>{info.whatsapp ? `WhatsApp: ${info.whatsapp}` : 'WhatsApp ainda não informado.'}</p>{info.instagram && <p>Instagram: @{info.instagram}</p>}<a className="profile-area-link text-link" href="#atendimento">Consultar cidades atendidas</a></section> }]} />
      {!readOnly && adding && <Modal title="Adicionar ao perfil" onClose={()=>setAdding(false)}><nav className="profile-add-menu" aria-label="Adicionar ao perfil"><Link onClick={()=>setAdding(false)} to={`/conta/profissional/${businessId}/servicos?acao=novo`}>Adicionar serviço</Link>{offers&&<Link onClick={()=>setAdding(false)} to={`/conta/profissional/${businessId}/ofertas?acao=produto`}>Adicionar produto</Link>}{work && <button type="button" onClick={() => { setAdding(false); setAddingPhoto(true); }}>Adicionar foto de trabalho</button>}<button type="button" onClick={creator.choose}>Adicionar publicação</button>{creator.input}</nav></Modal>}
      {!readOnly && creator.editor}
      {enlarged && selectedPhoto && <WorkPhotoDetail image={<img className="preview-enlarged" src={enlarged.url} alt={selectedPhoto.caption || 'Foto de trabalho'} referrerPolicy="no-referrer" />} onCreatePost={!readOnly&&postsRepository?()=>{setEnlarged(null);creator.startWithPhoto({id:selectedPhoto.id,path:selectedPhoto.storage_path,caption:selectedPhoto.caption,kind:'portfolio'});}:undefined} caption={selectedPhoto.caption} serviceAssociated={!!selectedPhoto.service_id} service={services.find(s=>s.id===selectedPhoto.service_id)?.name} onClose={()=>setEnlarged(null)} onEdit={!readOnly?()=>{setEditingPhoto(selectedPhoto);setEnlarged(null);}:undefined} />}
      {!readOnly && deletingPhoto && work && <Modal title="Excluir foto de trabalho?" locked={deletePending} onClose={()=>{setDeletingPhoto(null);setDeleteError('');}}>
        <p>Esta foto será removida do portfólio e do armazenamento. A exclusão não pode ser desfeita. Publicações relacionadas não serão excluídas automaticamente.</p>
        {deleteError&&<p role="alert" className="form-error">{deleteError}</p>}
        <div className="work-actions"><button type="button" className="button button--secondary" disabled={deletePending} onClick={()=>{setDeletingPhoto(null);setDeleteError('');}}>Cancelar</button><button type="button" className="button button--danger" disabled={deletePending} onClick={()=>void removePortfolioPhoto()}>{deletePending?'Excluindo…':'Confirmar exclusão'}</button></div>
      </Modal>}
      {!readOnly && addingPhoto && work && <PhotoEditor services={services} canPublishToFeed={isPublished} onClose={() => setAddingPhoto(false)} onSave={async (id, file, caption, serviceId, newService, feedTitle) => {
        if (!file) return;
        await work.uploadPhoto(businessId, id, file, caption, serviceId);
        if (newService) await publishWorkService(businessId, id, newService.id, newService, 'photo', caption);
        if (feedTitle) await publishPortfolioToFeed(businessId, id, feedTitle);
        setContentSection('trabalhos');
        invalidatePublicQueries();
        setPostRefresh(n=>n+1);
      }} />}
      {!readOnly && editingPhoto && work && <PhotoEditor initial={editingPhoto} services={services} canPublishToFeed={isPublished} onClose={()=>setEditingPhoto(null)} onSave={async(id,_file,caption,serviceId,newService,feedTitle)=>{
        if (newService) await publishWorkService(businessId,id,newService.id,newService,'photo',caption);
        else await work.savePhotoDetails(businessId,id,caption,serviceId);
        if (feedTitle) await publishPortfolioToFeed(businessId,id,feedTitle);
        invalidatePublicQueries();
        setPostRefresh(n=>n+1);
      }} />}
    </>}
  </div>;
}
