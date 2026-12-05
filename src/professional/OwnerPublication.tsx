import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import {useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Modal} from '../components/Modal';
import type {BusinessRow} from '../lib/database.types';
import type {ProfessionalRepository} from './types';
import {professionalError} from './validation';
export function OwnerPublication({business,repository,onChanged,publishOnly=false}:{business:BusinessRow;repository:ProfessionalRepository|null;onChanged:()=>void;publishOnly?:boolean}){
 const [action,setAction]=useState<'publish'|'unpublish'|'delete'|null>(null),[pending,setPending]=useState(false),[error,setError]=useState('');const busy=useRef(false),navigate=useNavigate();
 if(!repository?.publication)return null;
 async function confirm(selected=action){if(!selected||busy.current||!repository?.publication)return;busy.current=true;setPending(true);setError('');try{await repository.publication(business.id,selected,business.status);invalidatePublicQueries();setAction(null);if(selected==='delete')navigate('/conta',{replace:true});else onChanged();}catch(e){setError(professionalError(e));}finally{busy.current=false;setPending(false);}}
 if(publishOnly)return <section className="owner-publication">
   <button type="button" className="button button--primary" disabled={pending} onClick={()=>void confirm('publish')}>{pending?'Publicando…':'Publicar meu perfil'}</button>
   {error&&<p className="form-error" role="alert">{error}</p>}
 </section>;
 const published = business.status === 'published';
 function chooseAction(next: 'publish' | 'unpublish' | 'delete') {
  setError('');
  setAction(next);
 }
 return <section aria-label="Publicação do perfil" className="owner-publication owner-publication--profile">
 {!published && <button type="button" className="button button--primary" aria-haspopup="dialog" onClick={() => chooseAction('publish')}>Publicar meu perfil</button>}
 <details className="profile-publication-settings">
  <summary>Gerenciar publicação do perfil</summary>
  <p className="field-help">{published ? 'Seu perfil está visível para clientes.' : 'Só você pode ver este perfil. Suas publicações têm visibilidade própria.'}</p>
  <div className="work-actions">
   {published && <button type="button" className="button button--secondary" onClick={() => chooseAction('unpublish')}>Despublicar perfil</button>}
   <button type="button" className="button button--secondary" onClick={() => chooseAction('delete')}>Excluir perfil profissional</button>
  </div>
 </details>
 {action&&<Modal title={action==='publish'?'Publicar seu perfil?':action==='delete'?'Excluir perfil profissional?':'Despublicar perfil?'} locked={pending} onClose={()=>setAction(null)}>
 <p>{business.name}</p><p>{action==='publish'?'Qualquer visitante poderá ver sua bio, apresentação, contatos, serviços ativos e fotos de trabalhos, e encontrar você na busca. Seus posts em rascunho continuam privados até você publicá-los separadamente. Confirme que tem autorização para divulgar essas informações e imagens.':action==='delete'?'O perfil e seus trabalhos sairão do ar. O histórico e os vínculos existentes serão preservados para integridade. Esta ação não exclui sua conta.':'O perfil, seus contatos e serviços deixam a busca. Seus posts públicos continuam no feed até você retirá-los separadamente.'}</p>
 {error&&<p role="alert">{error}</p>}<div className="work-actions"><button className="button button--secondary" disabled={pending} onClick={()=>setAction(null)}>Cancelar</button><button className="button button--primary" disabled={pending} onClick={()=>void confirm()}>{pending?'Aguarde…':'Confirmar'}</button></div>
 </Modal>}
 </section>;
}
