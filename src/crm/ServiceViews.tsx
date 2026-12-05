import {useCallback} from 'react';
import {useWorkRepository} from '../work/WorkProvider';
import {useOffers} from '../offers/OffersProvider';
import {usePublicQuery} from '../marketplace/usePublicQuery';
import {AppointmentHistory} from './agenda/AgendaSection';
import {useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Plus,ClipboardList,ArrowLeft,Search} from 'lucide-react';
import {Modal} from '../components/Modal';
import {useCrmRead,useCrmWrite} from './hooks';
import type {Estimate,EstimateStatus,Order,OrderStatus,Page} from './model';
import {date,estimateLabels,estimateNext,orderLabels,orderNext,money} from './model';
import {EstimateForm} from './EstimateForm';
import {LoadState,Pages} from './shared';

export function ServicesSection({business}:{business:string}){
 const [params,setParams]=useSearchParams(),[tab,setTab]=useState<'estimates'|'orders'>(()=>params.get('aba')==='ordens'?'orders':'estimates'),[create,setCreate]=useState(params.get('novo')==='1'),[q,setQ]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1);
 const offers=useOffers(true), work=useWorkRepository();
 const readCatalog=useCallback(async()=>{
  if(tab!=='orders')return [];
  const [entries,legacy]=await Promise.all([offers?.list(business,true)??[],work?.list(business)??null]);
  return [
   ...entries.filter(offer=>offer.kind==='service').map(offer=>({...offer,key:'offer:'+offer.id})),
   ...(legacy?.services??[]).map(service=>({...service,key:'service:'+service.id})),
  ].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 },[business,offers,tab,work]);
 const catalog=usePublicQuery('crm-service-catalog:'+business,readCatalog);
 const read=useCrmRead<Page<Estimate|Order>>(business,tab,{q:search,page_number:page}),selected=params.get('orcamento');
 function select(id:string|null){setParams(current=>{const next=new URLSearchParams(current);if(id)next.set('orcamento',id);else next.delete('orcamento');next.delete('novo');next.delete('cliente');return next;});}
 if(selected)return <EstimateDetail key={selected} business={business} id={selected} onBack={()=>{select(null);read.refresh();}}/>;
 return <section className="crm-section"><header className="crm-section-heading"><div><h2>Serviços e orçamentos</h2><p>Do primeiro orçamento à conclusão do trabalho.</p></div><button className="button button--primary" onClick={()=>setCreate(true)}><Plus size={18}/>Novo orçamento</button></header>
 <div className="crm-subtabs" aria-label="Tipo de registro"><button aria-pressed={tab==='estimates'} onClick={()=>{setTab('estimates');setPage(1);}}>Orçamentos</button><button aria-pressed={tab==='orders'} onClick={()=>{setTab('orders');setPage(1);}}>Serviços</button></div>
 {tab==='orders'&&<section aria-label="Catálogo de serviços">
   <h3>Serviços cadastrados</h3>
   <LoadState loading={catalog.loading} error={catalog.error ? "Não foi possível carregar os serviços cadastrados." : undefined} retry={catalog.retry}/>
   {Array.isArray(catalog.data)&& (catalog.data.length ?
     <ul className="crm-record-list">{catalog.data.map(item=><li key={item.key} className="crm-record">
       <span><strong>{item.name}</strong>{item.description&&<small>{item.description}</small>}</span>
       <span>{item.price_amount_cents===null?'Sob orçamento':money(item.price_amount_cents)}{!item.active&&<small>Oculto no perfil</small>}</span>
     </li>)}</ul> : <p>Nenhum serviço cadastrado.</p>)}
   <h3>Ordens de serviço</h3>
 </section>}
 <form className="crm-search" onSubmit={e=>{e.preventDefault();setSearch(q.trim());setPage(1);}}><label className="sr-only" htmlFor="crm-services-search">Pesquisar serviços ou orçamentos</label><input id="crm-services-search" maxLength={200} placeholder="Título ou nome do cliente" value={q} onChange={e=>setQ(e.target.value)}/><button className="button button--secondary" aria-label="Pesquisar serviços"><Search size={18}/></button></form>
 <LoadState {...read} retry={read.refresh}/>{read.data&&<>{read.data.items.length?<ul className="crm-record-list">{read.data.items.map(item=><li key={item.id}>{tab==='estimates'?<button className="crm-record" onClick={()=>select(item.id)}><span className="crm-record-icon"><ClipboardList size={20}/></span><span><strong>{item.title}</strong><small>{item.client_name} · {date(item.created_at)}</small></span><span><b>{money(item.total_cents)}</b><small className={`crm-status crm-status--${item.status}`}>{estimateLabels[item.status as EstimateStatus]}</small></span></button>:<OrderCard business={business} order={item as Order} onChanged={read.refresh} onEstimate={select}/>}</li>)}</ul>:<div className="crm-empty"><ClipboardList size={30}/><h3>{search?'Nenhum registro encontrado':tab==='estimates'?'Prepare seu primeiro orçamento':'Seus próximos trabalhos ficam aqui'}</h3><p>{tab==='orders'?'Aprove um orçamento e gere o serviço a partir dele.':'Selecione um cliente e detalhe o trabalho.'}</p></div>}<Pages data={read.data} page={page} setPage={setPage}/></>}
 {create&&<EstimateForm business={business} clientId={params.get('cliente')??undefined} onClose={()=>{setCreate(false);select(null);}} onSaved={e=>{setCreate(false);select(e.id);read.refresh();}}/>}
 </section>;
}
function EstimateDetail({business,id,onBack}:{business:string;id:string;onBack:()=>void}){
 const read=useCrmRead<Estimate>(business,'estimate',{target_id:id}),action=useCrmWrite(business),[edit,setEdit]=useState(false),[next,setNext]=useState<EstimateStatus|'order'|null>(null),[orderId]=useState(()=>crypto.randomUUID()),[notice,setNotice]=useState(''),e=read.data;
 return <section className="crm-section"><button className="text-link crm-back" onClick={onBack}><ArrowLeft size={16}/>Voltar aos serviços</button><LoadState {...read} retry={read.refresh}/>{notice&&<p role="status" className="form-notice">{notice}</p>}{e&&<>
 <header className="crm-section-heading"><div><span className="crm-eyebrow">Orçamento · {date(e.created_at)}</span><h2>{e.title}</h2><p>{e.client_name}</p></div><span className={`crm-status crm-status--${e.status}`}>{estimateLabels[e.status]}</span></header>
 {e.description&&<p className="crm-long-text">{e.description}</p>}
 <ul className="crm-record-list">{e.items?.map((i,index)=><li className="crm-quote-line" key={i.id??index}><span><strong>{i.description}</strong><small>{i.quantity.toLocaleString('pt-BR')} × {money(i.unit_cents)}</small></span><b>{money(i.total_cents??Math.round(i.quantity*i.unit_cents))}</b></li>)}</ul>
 <div className="crm-total"><span>Total</span><strong>{money(e.total_cents)}</strong></div>
 <div className="crm-actions">{e.status==='draft'&&<button className="button button--secondary" onClick={()=>setEdit(true)}>Editar orçamento</button>}{estimateNext[e.status].filter(s=>!(s==='cancelled'&&e.order_id)).map(status=><button className={`button button--${status==='cancelled'||status==='refused'?'secondary':'primary'}`} key={status} onClick={()=>setNext(status)}>{status==='sent'?'Registrar como enviado':status==='approved'?'Aprovar orçamento':status==='refused'?'Recusar orçamento':'Cancelar orçamento'}</button>)}{e.status==='approved'&&!e.order_id&&<button className="button button--primary" onClick={()=>setNext('order')}>Gerar serviço</button>}</div>
 {e.order_id&&<p className="field-help">Este orçamento já possui um serviço. Consulte o andamento na lista de Serviços.</p>}
 {e.status!=='draft'&&<p className="field-help">O conteúdo deste orçamento está preservado. Alterações no catálogo não modificam estes itens.</p>}
 {edit&&<EstimateForm business={business} estimate={e} onClose={()=>setEdit(false)} onSaved={()=>{setEdit(false);read.refresh();}}/>}
 {next&&<Modal title={next==='order'?'Gerar serviço deste orçamento?':`Registrar como ${estimateLabels[next].toLowerCase()}?`} locked={action.pending} onClose={()=>setNext(null)}><p>{next==='order'?'Será criado um único serviço, com o cliente, a descrição e os valores deste orçamento aprovado.':'Esta ação registra o status internamente. Não envia mensagens, e-mails ou cobranças ao cliente.'}</p>{action.error&&<p role="alert" className="form-error">{action.error}</p>}<button className="button button--primary" disabled={action.pending} onClick={async()=>{const result=next==='order'?await action.execute<Order>('order_create',orderId,e.version,{estimate_id:e.id}):await action.execute<Estimate>('estimate_status',e.id,e.version,{status:next});if(result){setNotice(next==='order'?'Serviço criado. Consulte o andamento na lista de Serviços.':'Status atualizado.');setNext(null);read.refresh();}}}>{action.pending?'Confirmando…':'Confirmar'}</button></Modal>}
 </>}</section>;
}
function OrderCard({business,order,onChanged,onEstimate}:{business:string;order:Order;onChanged:()=>void;onEstimate:(id:string)=>void}){
 const action=useCrmWrite(business),[next,setNext]=useState<OrderStatus|null>(null),[showAgenda,setShowAgenda]=useState(false);
 return <article className="crm-order"><div className="crm-record"><span><strong>{order.title}</strong><small>{order.client_name}</small></span><span><b>{money(order.total_cents)}</b><small className={`crm-status crm-status--${order.status}`}>{orderLabels[order.status]}</small></span></div><div className="crm-actions"><button className="text-link" onClick={()=>onEstimate(order.estimate_id)}>Ver orçamento</button>{orderNext[order.status].map(status=><button className="text-link" key={status} onClick={()=>setNext(status)}>{status==='in_progress'?'Iniciar serviço':status==='completed'?'Concluir serviço':'Cancelar serviço'}</button>)}</div>
 {order.status==='completed'&&<Link className="text-link" to={`/conta/gestao/${business}/financeiro?ordem=${order.id}`}>Registrar recebimento no Financeiro</Link>}
 <details onToggle={e=>setShowAgenda(e.currentTarget.open)}><summary>Atendimentos deste serviço</summary>{showAgenda&&<AppointmentHistory business={business} clientId={order.client_id} orderId={order.id}/>}</details>
 {next&&<Modal title={`Registrar serviço como ${orderLabels[next].toLowerCase()}?`} locked={action.pending} onClose={()=>setNext(null)}><p>A atualização ficará no histórico deste negócio. Não haverá cobrança automática.</p>{action.error&&<p role="alert" className="form-error">{action.error}</p>}<button className="button button--primary" disabled={action.pending} onClick={async()=>{if(await action.execute('order_status',order.id,order.version,{status:next})){setNext(null);onChanged();}}}>{action.pending?'Salvando…':'Confirmar'}</button></Modal>}
 </article>;
}
