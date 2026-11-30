import {BriefcaseBusiness,ArrowUpRight} from 'lucide-react';
import {Link} from 'react-router-dom';
import {useCrmRead} from './hooks';
import type {CrmBusiness} from './model';
import './crm.scss';
export function CrmEntry({businessId}:{businessId?:string}){
 const {data}=useCrmRead<CrmBusiness[]>('','businesses');
 if(!data?.length)return null;
 const selected=data.find(b=>b.id===businessId)??data[0]!;
 return <section className="crm-entry" aria-label="Gestão do meu negócio"><BriefcaseBusiness size={25} aria-hidden="true"/><div><span>Meu negócio</span><h2>Minha Gestão</h2><p>Clientes, orçamentos e serviços em um só lugar.</p></div><Link className="button button--primary" to={`/conta/gestao/${selected.id}`}>Abrir gestão <ArrowUpRight size={18} aria-hidden="true"/></Link></section>;
}
