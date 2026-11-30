import {BriefcaseBusiness,ArrowUpRight} from 'lucide-react';
import {Link} from 'react-router-dom';
import {useCrmRead} from './hooks';
import type {CrmBusiness} from './model';
import './crm.scss';
export function CrmEntry({businessId}:{businessId?:string}){
 const {data,loading,error,refresh}=useCrmRead<CrmBusiness[]>('','businesses');
 if(loading)return <p className="field-help" role="status">Verificando acesso à Minha Gestão…</p>;
 if(error)return <section className="crm-section" aria-label="Acesso à Minha Gestão"><h2>Minha Gestão</h2><p role="alert">Não foi possível verificar seu acesso à gestão. {error}</p><button type="button" className="button button--secondary" onClick={refresh}>Tentar novamente</button></section>;
 if(!data?.length)return null;
 const selected=data.find(b=>b.id===businessId)??data[0]!;
 return <section className="crm-entry" aria-label="Gestão do meu negócio"><BriefcaseBusiness size={25} aria-hidden="true"/><div><span>Meu negócio</span><h2>Minha Gestão</h2><p>Clientes, orçamentos e serviços em um só lugar.</p></div><Link className="button button--primary" to={`/conta/gestao/${selected.id}`}>Abrir gestão <ArrowUpRight size={18} aria-hidden="true"/></Link></section>;
}
