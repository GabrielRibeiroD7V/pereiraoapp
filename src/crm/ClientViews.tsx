import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Plus,Search,ArrowLeft,UserRound,Archive,ClipboardList} from 'lucide-react';
import {useCrmRead,useCrmWrite} from './hooks';
import {date,emptyClient,estimateLabels,orderLabels,money,validateClient} from './model';
import type {Client,ClientInput,ClientHistory,Page} from './model';
import {FormDialog,LoadState,Pages} from './shared';
import {Modal} from '../components/Modal';

function ClientForm({business,client,onClose,onSaved}:{business:string;client?:Client;onClose:()=>void;onSaved:(c:Client)=>void}){
 const initial:ClientInput=client?{name:client.name,phone:client.phone,whatsapp:client.whatsapp,email:client.email,address:client.address,notes:client.notes}:emptyClient();
 const [input,setInput]=useState(initial),[id]=useState(()=>client?.id??crypto.randomUUID()),[validation,setValidation]=useState('');
 const action=useCrmWrite(business),dirty=JSON.stringify(input)!==JSON.stringify(initial);
 function field(key:keyof ClientInput,value:string){setInput(v=>({...v,[key]:['phone','whatsapp'].includes(key)?value.replace(/\D/g,''):value}));}
 return <FormDialog title={client?'Editar cliente':'Cadastrar cliente'} dirty={dirty} pending={action.pending} onClose={onClose}><form className="crm-form" onSubmit={async event=>{event.preventDefault();const clean={...input,name:input.name.trim(),email:input.email.trim()};const error=validateClient(clean);setValidation(error);if(error)return;const saved=await action.execute<Client>('client_save',id,client?.version??0,clean);if(saved)onSaved(saved);}}>
  <p className="field-help">Cadastro privado deste negócio. Apenas o nome é obrigatório.</p>
  <fieldset disabled={action.pending}><label>Nome<input autoFocus required maxLength={160} value={input.name} onChange={e=>field('name',e.target.value)} autoComplete="off"/></label><div className="crm-form-grid"><label>Telefone<input inputMode="tel" maxLength={20} value={input.phone} onChange={e=>field('phone',e.target.value)} autoComplete="off"/></label><label>WhatsApp<input inputMode="tel" maxLength={20} value={input.whatsapp} onChange={e=>field('whatsapp',e.target.value)} autoComplete="off"/></label></div><label>E-mail<input type="email" maxLength={254} value={input.email} onChange={e=>field('email',e.target.value)} autoComplete="off"/></label><label>Endereço<textarea maxLength={500} rows={2} value={input.address} onChange={e=>field('address',e.target.value)}/></label><label>Observações internas<textarea maxLength={4000} rows={3} value={input.notes} onChange={e=>field('notes',e.target.value)}/></label></fieldset>
  {(validation||action.error)&&<p role="alert" className="form-error">{validation||action.error}</p>}
  <button className="button button--primary" disabled={action.pending}>{action.pending?'Salvando…':'Salvar cliente'}</button>
 </form></FormDialog>;
}
export function ClientsSection({business}:{business:string}){
 const [q,setQ]=useState(''),[search,setSearch]=useState(''),[archived,setArchived]=useState(false),[page,setPage]=useState(1),[selected,setSelected]=useState<string|null>(null),[create,setCreate]=useState(false);
 const read=useCrmRead<Page<Client>>(business,'clients',{q:search,include_archived:archived,page_number:page});
 if(selected)return <ClientDetail key={selected} business={business} id={selected} onBack={()=>{setSelected(null);read.refresh();}}/>;
 return <section className="crm-section"><header className="crm-section-heading"><div><h2>Clientes</h2><p>Contatos e histórico do seu negócio.</p></div><button className="button button--primary" onClick={()=>setCreate(true)}><Plus size={18} aria-hidden="true"/>Cadastrar cliente</button></header>
 <form className="crm-search" onSubmit={e=>{e.preventDefault();setPage(1);setSearch(q.trim());}}><label className="sr-only" htmlFor="crm-client-search">Pesquisar clientes por nome ou contato</label><input id="crm-client-search" placeholder="Nome, telefone ou e-mail" maxLength={200} value={q} onChange={e=>setQ(e.target.value)}/><button className="button button--secondary" aria-label="Pesquisar clientes"><Search size={18}/></button></form>
 <label className="crm-check"><input type="checkbox" checked={archived} onChange={e=>{setArchived(e.target.checked);setPage(1);}}/>Incluir clientes arquivados</label>
 <LoadState {...read} retry={read.refresh}/>
 {read.data&&<>{read.data.items.length?<ul className="crm-record-list">{read.data.items.map(c=><li key={c.id}><button className="crm-record" onClick={()=>setSelected(c.id)}><span className="crm-record-icon"><UserRound size={20}/></span><span><strong>{c.name}</strong><small>{c.phone||c.whatsapp||c.email||'Sem contato informado'}</small></span><span className={`crm-status ${c.archived_at?'crm-status--muted':''}`}>{c.archived_at?'Arquivado':'Ativo'}</span></button></li>)}</ul>:<div className="crm-empty"><UserRound size={30}/><h3>{search||archived?'Nenhum cliente encontrado':'Seus clientes começam aqui'}</h3><p>Cadastre o primeiro cliente ou ajuste sua pesquisa.</p></div>}<Pages data={read.data} page={page} setPage={setPage}/></>}
 {create&&<ClientForm business={business} onClose={()=>setCreate(false)} onSaved={c=>{setCreate(false);setSelected(c.id);read.refresh();}}/>}
 </section>;
}
function ClientDetail({business,id,onBack}:{business:string;id:string;onBack:()=>void}){
 const read=useCrmRead<ClientHistory>(business,'client',{target_id:id}),action=useCrmWrite(business),[edit,setEdit]=useState(false),[archive,setArchive]=useState(false),c=read.data;
 return <section className="crm-section"><button className="text-link crm-back" onClick={onBack}><ArrowLeft size={16}/>Voltar aos clientes</button><LoadState {...read} retry={read.refresh}/>{c&&<>
 <header className="crm-section-heading"><div><span className="crm-eyebrow">Cliente desde {date(c.created_at)}</span><h2>{c.name}</h2>{c.archived_at&&<span className="crm-status crm-status--muted">Arquivado</span>}</div><div className="crm-actions"><button className="button button--secondary" onClick={()=>setEdit(true)}>Editar cliente</button><button className="text-link" onClick={()=>setArchive(true)}><Archive size={16}/>{c.archived_at?'Restaurar cliente':'Arquivar cliente'}</button></div></header>
 <dl className="crm-details">{[['Telefone',c.phone],['WhatsApp',c.whatsapp],['E-mail',c.email],['Endereço',c.address],['Observações internas',c.notes]].map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value||'Não informado'}</dd></div>)}</dl>
 <header className="crm-section-heading"><h3>Histórico do cliente</h3>{!c.archived_at&&<Link className="button button--primary" to={`/conta/gestao/${business}/servicos?novo=1&cliente=${c.id}`}><Plus size={16}/>Criar orçamento</Link>}</header>
 <p className="field-help">Até 50 orçamentos e 50 serviços mais recentes. Consulte todos em Serviços.</p>
 {!c.estimates.length&&!c.orders.length&&<div className="crm-empty"><ClipboardList size={26}/><p>Nenhum orçamento ou serviço vinculado.</p></div>}
 <ul className="crm-record-list">{c.estimates.map(e=><li key={e.id}><Link className="crm-record" to={`/conta/gestao/${business}/servicos?orcamento=${e.id}`}><span><strong>{e.title}</strong><small>{date(e.created_at)} · Orçamento · {estimateLabels[e.status]}</small></span><b>{money(e.total_cents)}</b></Link></li>)}{c.orders.map(o=><li key={o.id}><Link className="crm-record" to={`/conta/gestao/${business}/servicos?orcamento=${o.estimate_id}`}><span><strong>{o.title}</strong><small>Serviço · {orderLabels[o.status]}</small></span><b>{money(o.total_cents)}</b></Link></li>)}</ul>
 {edit&&<ClientForm client={c} business={business} onClose={()=>setEdit(false)} onSaved={()=>{setEdit(false);read.refresh();}}/>}
 {archive&&<Modal title={c.archived_at?'Restaurar cliente?':'Arquivar cliente?'} locked={action.pending} onClose={()=>setArchive(false)}><p>{c.archived_at?'O cliente voltará a aparecer para novos orçamentos.':'O cliente sairá da seleção de novos orçamentos. O histórico e os serviços serão preservados.'}</p>{action.error&&<p role="alert" className="form-error">{action.error}</p>}<button className="button button--primary" disabled={action.pending} onClick={async()=>{if(await action.execute('client_archive',c.id,c.version,{archived:!c.archived_at})){setArchive(false);read.refresh();}}}>{action.pending?'Confirmando…':'Confirmar'}</button></Modal>}
 </>}</section>;
}
