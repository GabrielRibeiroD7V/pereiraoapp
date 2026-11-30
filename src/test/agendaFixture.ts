// Synthetic, local-only fixture. Never imported by the real Agenda module.
import type{AgendaRepository,Appointment,AgendaContext,AgendaPage,SaveResult}from'../crm/agenda/model';
import{outsideHours,overlaps,localDateTime,daysBetween,addDays,transitions}from'../crm/agenda/model';
import{emptyHours}from'../hours/model';
import type{Order}from'../crm/model';
import{crmTenantA,crmTenantB}from'./crmFixture';
export function agendaFixture(options:{empty?:boolean;clients?:()=>{id:string;business_id:string;name:string;archived_at:string|null}[];orders?:()=>Order[]}={}){
 const zone='America/Campo_Grande',today=localDateTime(new Date(),zone).slice(0,10),cid='00000000-0000-4000-8000-00000000f101';
 const contexts:Record<string,AgendaContext>={[crmTenantA]:{timezone:zone,hours:{...emptyHours(),enabled:true,schedule:Array.from({length:7},()=>[{start:'08:00',end:'12:00'},{start:'13:00',end:'18:00'}])}},[crmTenantB]:{timezone:'America/Sao_Paulo',hours:null}};
 let rows:Appointment[]=options.empty?[]:[{id:'00000000-0000-4000-8000-00000000a201',business_id:crmTenantA,client_id:cid,client_name:'Cliente de demonstração',order_id:null,title:'Visita técnica de demonstração',description:'Dado sintético. Nenhum lembrete será enviado.',notes:'',starts_at:today+'T13:00:00.000Z',ends_at:today+'T14:00:00.000Z',timezone:zone,status:'scheduled',version:1,history:[{action:'appointment_create',version:1,created_at:today+'T12:00:00Z'}]}];
 const receipts=new Map<string,{body:string;id:string}>();const audit:{id:string;action:string}[]=[];
 function context(business:string){if(!contexts[business])throw{code:'42501'};return contexts[business]!;}
 function get(business:string,id:string){context(business);const a=rows.find(a=>a.business_id===business&&a.id===id);if(!a)throw{code:'P0002'};return structuredClone({...a,outside_hours:outsideHours(contexts[business]!.hours,a.starts_at,a.ends_at)});}
 const repo:AgendaRepository={async query<T>(business:string,section:string,p:Record<string,unknown>={}){const ctx=context(business);let result:unknown;
  if(section==='context')result=ctx;
  else if(section==='get')result=get(business,String(p.id));
  else if(section==='order'){result=options.orders?.().find(o=>o.business_id===business&&o.id===p.id);if(!result)throw{code:'P0002'};}
  else{let items=rows.filter(a=>a.business_id===business&&(section==='history'||Date.parse(a.starts_at)<Date.parse(String(p.to))&&Date.parse(a.ends_at)>Date.parse(String(p.from)))&&(!p.client_id||a.client_id===p.client_id)&&(!p.order_id||a.order_id===p.order_id)&&(!p.status||a.status===p.status)&&(!p.q||(a.title+' '+a.description+' '+a.client_name).toLowerCase().includes(String(p.q).toLowerCase()))).sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id));const page=Number(p.page??1),days:Record<string,number>={};if(section!=='history'){for(const day of daysBetween(localDateTime(String(p.from),ctx.timezone).slice(0,10),addDays(localDateTime(String(p.to),ctx.timezone).slice(0,10),1)))days[day]=items.filter(a=>localDateTime(a.starts_at,ctx.timezone).slice(0,10)<=day&&localDateTime(new Date(Date.parse(a.ends_at)-1),ctx.timezone).slice(0,10)>=day).length;}result={items:items.slice((page-1)*20,page*20),total:items.length,page,page_size:20,days,timezone:ctx.timezone} satisfies AgendaPage;}
  return structuredClone(result) as T;
 },async command(business,command,id,version,request,p):Promise<SaveResult>{const ctx=context(business),key=business+'/'+request,body=JSON.stringify([command,id,version,p]),receipt=receipts.get(key);if(receipt){if(receipt.body!==body)throw{code:'23514'};return{saved:true,appointment:get(business,receipt.id)};}
  const old=rows.find(a=>a.business_id===business&&a.id===id);if((old?.version??0)!==version)throw{code:'40001'};let action:string;
  if(command==='save'){
   if(old&&old.status!=='scheduled')throw{code:'23514'};
   const conflicts=rows.filter(a=>a.business_id===business&&a.id!==id&&['scheduled','in_progress'].includes(a.status)&&overlaps(a,p as Pick<Appointment,'starts_at'|'ends_at'>));
   const token=JSON.stringify([id,p.starts_at,p.ends_at,conflicts.map(a=>[a.id,a.version])]);if(conflicts.length&&p.conflict_token!==token)return{saved:false,conflicts:structuredClone(conflicts),conflict_token:token};
   const client=options.clients?.().find(c=>c.business_id===business&&c.id===p.client_id);if(options.clients&&!client)throw{code:'23514'};
   const a={...old,id,business_id:business,client_id:String(p.client_id),client_name:client?.name??'Cliente de demonstração',order_id:p.order_id?String(p.order_id):null,title:String(p.title),description:String(p.description??''),notes:String(p.notes??''),starts_at:String(p.starts_at),ends_at:String(p.ends_at),timezone:ctx.timezone,status:'scheduled' as const,version:version+1};action=old?(old.starts_at!==a.starts_at||old.ends_at!==a.ends_at?'appointment_reschedule':'appointment_edit'):'appointment_create';rows=rows.filter(x=>x.id!==id).concat(a);
  }else{if(!old||!transitions[old.status].includes(p.status as Appointment['status']))throw{code:'23514'};old.status=p.status as Appointment['status'];old.version++;action='appointment_'+old.status;}
  const saved=rows.find(a=>a.id===id)!;saved.history=[...(old?.history??[]),{action,version:saved.version,created_at:new Date().toISOString()}];audit.push({id,action});receipts.set(key,{body,id});return{saved:true,appointment:get(business,id)};
 }};
 return{repo,getRows:()=>rows,audit,contexts};
}
