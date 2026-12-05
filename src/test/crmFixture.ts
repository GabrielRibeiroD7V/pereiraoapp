// Synthetic repository for component tests and the protected QA Preview ONLY. Never imported by runtime CRM.
import type {Client,ClientHistory,Estimate,Order,CrmBusiness,CrmRepository,EstimateItem,Query,Command} from '../crm/model';
import {estimateTotal,emptyClient,validateClient,estimateNext,orderNext,validateItems} from '../crm/model';
export const crmTenantA='00000000-0000-4000-8000-000000000001',crmTenantB='00000000-0000-4000-8000-00000000f002';
const clientA='00000000-0000-4000-8000-00000000f101';
type State={clients:Client[];estimates:Estimate[];orders:Order[]};
export function crmFixture(options:{empty?:boolean;storage?:Pick<Storage,'getItem'|'setItem'>;businesses?:CrmBusiness[]}={}){
 const businesses:CrmBusiness[]=options.businesses??[{id:crmTenantA,name:'Oficina de demonstração',type:'empresa',role:'owner'},{id:crmTenantB,name:'Autônomo de demonstração',type:'autonomo',role:'admin'}];
 const now='2026-11-30T12:00:00Z',key='pereirao.crm.preview.v1';
 let state:State={clients:options.empty?[]:[{...emptyClient(),id:clientA,business_id:crmTenantA,name:'Cliente de demonstração',email:'cliente@example.invalid',notes:'Registro sintético para homologação.',version:1,created_at:now,updated_at:now,archived_at:null}],estimates:[],orders:[]};
 if(!options.empty){state.estimates.push({id:'00000000-0000-4000-8000-00000000f201',business_id:crmTenantA,client_id:clientA,client_name:'Cliente de demonstração',title:'Manutenção e revisão de demonstração',description:'Orçamento sintético. Nenhuma cobrança será criada.',status:'draft',total_cents:29900,version:1,created_at:now,updated_at:now,items:[{description:'Serviço de revisão',quantity:1,unit_cents:29900,total_cents:29900}]});}
 try{const saved=options.storage?.getItem(key);if(saved)state=JSON.parse(saved) as State;}catch{}
 const receipts=new Map<string,{body:string;kind:string;id:string}>(),audit:{business:string;command:string;id:string}[]=[];
 const clone=<T,>(value:T):T=>structuredClone(value);
 function check(business:string){if(!businesses.some(b=>b.id===business))throw{code:'42501'};}
 const repo:CrmRepository={
  async businesses(){return clone(businesses);},
  async query<T>(business:string,section:string,q:Query={}){check(business);const clients=state.clients.filter(c=>c.business_id===business),estimates=state.estimates.filter(e=>e.business_id===business),orders=state.orders.filter(o=>o.business_id===business);let result:unknown;
   const name=(id:string)=>clients.find(c=>c.id===id)?.name??'';
   if(section==='dashboard')result={clients:clients.filter(c=>!c.archived_at).length,open_estimates:estimates.filter(e=>['draft','sent'].includes(e.status)).length,active_orders:orders.filter(o=>['planned','in_progress'].includes(o.status)).length,approved_estimates:estimates.filter(e=>e.status==='approved').length};
   else if(section==='client'){const c=clients.find(c=>c.id===q.target_id);if(!c)throw{code:'P0002'};result={...c,estimates:estimates.filter(e=>e.client_id===c.id),orders:orders.filter(o=>o.client_id===c.id)} satisfies ClientHistory;}
   else if(section==='estimate'){const e=estimates.find(e=>e.id===q.target_id);if(!e)throw{code:'P0002'};result={...e,client_name:name(e.client_id),order_id:orders.find(o=>o.estimate_id===e.id)?.id??null};}
   else if(section==='order'){const row=orders.find(order=>order.id===q.target_id);if(!row)throw{code:'P0002'};result={...row,client_name:name(row.client_id)};}
   else if(section==='catalog')result=[{id:'00000000-0000-4000-8000-00000000f301',source:'offer',name:'Revisão do catálogo demonstrativo',description:'Referência sintética',price_cents:19900}];
   else{
    const search=(q.q??'').toLocaleLowerCase('pt-BR'), digits=search.replace(/\D/g,'');
    const rows=section==='clients'||section==='clients_archived'?clients
     .filter(c=>section==='clients_archived'?!!c.archived_at:q.include_archived||!c.archived_at)
     .filter(c=>[c.name,c.phone,c.whatsapp,c.email].join(' ').toLocaleLowerCase('pt-BR').includes(search)
      ||!!digits&&[c.phone,c.whatsapp].join(' ').includes(digits))
     :section==='estimates'?estimates.map(e=>({...e,client_name:name(e.client_id),order_id:orders.find(o=>o.estimate_id===e.id)?.id??null}))
      .filter(e=>[e.title,e.client_name].join(' ').toLowerCase().includes(search))
     :orders.map(o=>({...o,client_name:name(o.client_id)})).filter(o=>[o.title,o.client_name].join(' ').toLowerCase().includes(search));
    const p=q.page_number??1;result={items:rows.slice((p-1)*20,p*20),total:rows.length,page:p,page_size:20};
   }
   return clone(result as T);
  },
  async command<T>(business:string,command:Command,id:string,version:number,requestId:string,payload:Record<string,unknown>){check(business);const body=JSON.stringify([command,id,version,payload]),receiptKey=`${business}/${requestId}`,prior=receipts.get(receiptKey);const stamp=new Date().toISOString();let result:Client|Estimate|Order|undefined;
   if(prior){if(prior.body!==body)throw{code:'23514'};const rows=prior.kind==='client'?state.clients:prior.kind==='estimate'?state.estimates:state.orders;return clone(rows.find(r=>r.business_id===business&&r.id===prior.id) as T);}
   if(command==='client_save'){const current=state.clients.find(c=>c.id===id);if(current&&(current.business_id!==business||current.version!==version)||!current&&version!==0)throw{code:'40001'};const input={...emptyClient(),...payload} as ReturnType<typeof emptyClient>;if(validateClient(input))throw{code:'23514'};result={...input,id,business_id:business,version:(current?.version??0)+1,archived_at:current?.archived_at??null,created_at:current?.created_at??stamp,updated_at:stamp};state.clients=state.clients.filter(c=>c.id!==id).concat(result);}
   else if(command==='client_archive'){const c=state.clients.find(c=>c.id===id&&c.business_id===business);if(!c||c.version!==version)throw{code:'40001'};result=Object.assign(c,{archived_at:payload.archived?stamp:null,updated_at:stamp,version:c.version+1});}
   else if(command==='estimate_save'){const e=state.estimates.find(e=>e.id===id);if(e&&(e.business_id!==business||e.version!==version||e.status!=='draft')||!e&&version!==0)throw{code:'40001'};const client=state.clients.find(c=>c.business_id===business&&c.id===payload.client_id&&!c.archived_at),items=payload.items as EstimateItem[];if(!client||validateItems(items))throw{code:'23514'};result={id,business_id:business,client_id:client.id,client_name:client.name,title:String(payload.title),description:String(payload.description??''),status:'draft',items:clone(items.map(i=>({...i,total_cents:estimateTotal([i])}))),total_cents:estimateTotal(items),version:(e?.version??0)+1,created_at:e?.created_at??stamp,updated_at:stamp};state.estimates=state.estimates.filter(e=>e.id!==id).concat(result);}
   else if(command==='estimate_status'){const e=state.estimates.find(e=>e.id===id&&e.business_id===business);if(!e||e.version!==version)throw{code:'40001'};if(!estimateNext[e.status].includes(payload.status as Estimate['status'])||(e.status==='approved'&&payload.status==='cancelled'&&state.orders.some(o=>o.business_id===business&&o.estimate_id===e.id)))throw{code:'23514'};result=Object.assign(e,{status:payload.status,version:e.version+1,updated_at:stamp});}
   else if(command==='order_create'){const e=state.estimates.find(e=>e.id===payload.estimate_id&&e.business_id===business);if(!e||e.status!=='approved'||e.version!==version||!state.clients.some(c=>c.id===e.client_id&&c.business_id===business&&!c.archived_at))throw{code:'23514'};result=state.orders.find(o=>o.business_id===business&&o.estimate_id===e.id);if(!result){result={id,business_id:business,client_id:e.client_id,client_name:e.client_name,estimate_id:e.id,title:e.title,description:e.description,status:'planned',total_cents:e.total_cents,version:1,created_at:stamp,updated_at:stamp};state.orders.push(result);}}
   else{const o=state.orders.find(o=>o.id===id&&o.business_id===business);if(!o||o.version!==version)throw{code:'40001'};if(!orderNext[o.status].includes(payload.status as Order['status']))throw{code:'23514'};result=Object.assign(o,{status:payload.status,version:o.version+1,updated_at:stamp});}
   const kind=command.startsWith('client')?'client':command.startsWith('estimate')?'estimate':'order';receipts.set(receiptKey,{body,kind,id:result.id});audit.push({business,command,id:result.id});options.storage?.setItem(key,JSON.stringify(state));return clone(result as T);
  }
 };
 return{repo,audit,getState:()=>clone(state)};
}
