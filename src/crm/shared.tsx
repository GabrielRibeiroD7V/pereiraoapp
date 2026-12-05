import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {Modal} from '../components/Modal';
import type {Page} from './model';
export function LoadState({loading,error,retry}:{loading:boolean;error?:string;retry:()=>void}){return <>{loading&&<p role="status">Carregando sua gestão…</p>}{error&&<div role="alert" className="form-error"><p>{error}</p><button type="button" className="text-link" onClick={retry}>Tentar novamente</button></div>}</>;}
export function Pages({data,page,setPage}:{data:Page<unknown>;page:number;setPage:(n:number)=>void}){return <nav className="crm-pagination" aria-label="Paginação"><button type="button" className="button button--secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button><span>Página {page} · {data.total} registro(s)</span><button type="button" className="button button--secondary" disabled={page*data.page_size>=data.total} onClick={()=>setPage(page+1)}>Próxima</button></nav>;}
export function FormDialog({title,dirty,pending,onClose,children}:{title:string;dirty:boolean;pending:boolean;onClose:()=>void;children:ReactNode}){
 const [leaving,setLeaving]=useState(false);
 useEffect(()=>{if(!dirty&&!pending)return;const block=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',block);return()=>window.removeEventListener('beforeunload',block);},[dirty,pending]);
 return <Modal title={leaving?'Descartar alterações?':title} locked={pending} onClose={()=>{if(dirty)setLeaving(true);else onClose();}}>{leaving?<><p>As alterações ainda não foram salvas.</p><div className="crm-actions"><button className="button button--secondary" onClick={()=>setLeaving(false)}>Continuar editando</button><button className="button button--danger" onClick={onClose}>Descartar alterações</button></div></>:children}</Modal>;
}

export function ConfirmCrmAction({ title, description, label, pending, error, onBack, onConfirm }: {
 title: string;
 description: string;
 label: string;
 pending: boolean;
 error?: string;
 onBack: () => void;
 onConfirm: () => void;
}) {
 return <Modal title={title} locked={pending} onClose={onBack}>
  <p>{description}</p>
  {error && <p role="alert" className="form-error">{error}</p>}
  <div className="crm-actions crm-confirm-actions">
   <button className="button button--secondary" type="button" disabled={pending} onClick={onBack}>Voltar</button>
   <button className="button button--primary" type="button" disabled={pending} onClick={onConfirm}>
    {pending ? 'Confirmando…' : label}
   </button>
  </div>
 </Modal>;
}
