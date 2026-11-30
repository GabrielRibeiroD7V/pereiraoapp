import type{SupabaseClient}from'@supabase/supabase-js';
import type{Database}from'../../lib/database.types';
import type{AgendaRepository,SaveResult}from'./model';
type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
export function createAgendaRepository(client:SupabaseClient<Database>):AgendaRepository{
 const rpc=client.rpc.bind(client) as unknown as Rpc;
 async function call<T>(name:string,args:Record<string,unknown>):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{const result=await Promise.race([Promise.resolve(rpc(name,args)),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject({code:'TIMEOUT'}),15000);})]);if(result.error)throw result.error;return result.data as T;}finally{clearTimeout(timer);}}
 return{query:(business,section,payload={})=>call('crm_agenda_query',{target_business:business,section,payload}),command:(business,command,id,version,request,payload)=>call<SaveResult>('crm_agenda_command',{target_business:business,command,identity:id,expected_version:version,request_id:request,payload})};
}
