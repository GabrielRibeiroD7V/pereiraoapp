import {PostOffer} from '../offers/PostOffer';
import {useCallback,useRef,useState} from 'react';
import {Link,useNavigate,useParams} from 'react-router-dom';
import {useProfessionalRepository} from '../professional/ProfessionalProvider';
import {usePosts} from '../posts/PostsProvider';
import {usePublicQuery} from '../marketplace/usePublicQuery';
import {QueryStatus} from '../marketplace/QueryStatus';
import {PostContent,postVisibility} from '../posts/PostContent';
import {PostBackLink} from '../posts/PostBackLink';
import {PostManagementMenu} from '../posts/PostManagementMenu';
import {ManagedPhoto} from '../posts/ManagedPhoto';
import {ManagedBusinessAvatar} from '../work/ManagedBusinessAvatar';
import {effectiveAvatarPath} from '../lib/mediaPath';
import {PostEditor} from '../posts/PostEditor';
import {Modal} from '../components/Modal';
import {postError} from '../posts/validation';
export function ManagedPostPage({readOnly=false}:{readOnly?:boolean}){
 const {businessId='',postId=''}=useParams(),professional=useProfessionalRepository(),{managed}=usePosts();
 const navigate=useNavigate();
 const [editing,setEditing]=useState(false),[confirmDelete,setConfirmDelete]=useState(false),[deleting,setDeleting]=useState(false),[deleteError,setDeleteError]=useState<string|null>(null);
 const deleteBusy=useRef(false);
 async function removePost(){
  if(!managed||deleteBusy.current||!data)return;
  deleteBusy.current=true;setDeleting(true);setDeleteError(null);
  try{await managed.command(businessId,postId,'delete');navigate(`/conta/profissional/${businessId}/publicacoes`,{replace:true});}
  catch(error){setDeleteError(postError(error));}
  finally{deleteBusy.current=false;setDeleting(false);}
 }
 const load=useCallback(async(signal:AbortSignal)=>{
  if(!professional||!managed)return null;
  const [business,post]=await Promise.all([professional.getEditable(businessId),managed.get(businessId,postId,signal)]);
  return post&&post.business_id===businessId?{business,post}:null;
 },[professional,managed,businessId,postId]);
 const state=usePublicQuery(`${businessId}:${postId}`,load),data=state.data;
 const profile=`/conta/profissional/${businessId}/${readOnly?'previa':'perfil'}`;
 return <div className="public-profile public-post-page"><PostBackLink fallback={profile}/><QueryStatus {...state}/>
  {data?<><PostContent headingLevel="h1" title={data.post.title} description={data.post.description} author={data.business.input.name} visibility={postVisibility(data.post.status)} createdAt={data.post.created_at} publishedAt={data.post.published_at}
    avatar={<ManagedBusinessAvatar path={effectiveAvatarPath(data.business.business)}/>}
    management={!readOnly&&<PostManagementMenu><button type="button" onClick={()=>setEditing(true)}>Editar publicação</button><button type="button" onClick={()=>{setDeleteError(null);setConfirmDelete(true);}}>Excluir publicação</button><Link to={`/conta/profissional/${businessId}/publicacoes`}>Gerenciar publicações</Link></PostManagementMenu>}
    images={data.post.images.filter(photo=>photo.mediaState!=='pending').map(photo=>({id:photo.id,content:<ManagedPhoto businessId={businessId} photo={photo}/>}))}
    actions={<><Link className="post-action" to={profile}>Ver perfil</Link><Link className="post-action" to={`${profile}#servicos`}>Conferir serviços</Link></>}/>
    <PostOffer post={postId} kind="professional" business={businessId} manage={!readOnly}/>{!readOnly&&editing&&<PostEditor businessId={businessId} businessName={data.business.input.name} initial={data.post} onClose={()=>setEditing(false)} onSave={async(id,input)=>{await managed!.save(businessId,id,input);state.retry();}}/>}
  </>:!state.loading&&!state.error&&<p>Publicação indisponível para esta conta.</p>}
  {confirmDelete&&data&&!readOnly&&<Modal title="Excluir publicação?" locked={deleting} onClose={()=>{setConfirmDelete(false);setDeleteError(null);}}>
   <p>{data.post.title}</p>
   <p className="field-help">A publicação será excluída. As fotografias originais do portfólio serão preservadas.</p>
   {deleteError&&<p className="form-error" role="alert">{deleteError}</p>}
   <div className="work-actions"><button type="button" className="button button--secondary" disabled={deleting} onClick={()=>{setConfirmDelete(false);setDeleteError(null);}}>Cancelar</button><button type="button" className="button button--primary" disabled={deleting} onClick={()=>void removePost()}>{deleting?'Excluindo…':'Confirmar exclusão'}</button></div>
  </Modal>}
 </div>;
}
