import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from '../lib/database.types';
import type {CrmRepository} from './model';
type Rpc=(name:string,args?:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
// The SQL is proposed in this PR; this narrow boundary avoids pretending generated remote types are already deployed.
export function createCrmRepository(client:SupabaseClient<Database>):CrmRepository{
 const rpc=client.rpc.bind(client) as unknown as Rpc;
 async function call<T>(name:string,args?:Record<string,unknown>):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{const result=await Promise.race([Promise.resolve(rpc(name,args)),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject({code:'TIMEOUT'}),15000);})]);if(result.error)throw result.error;return result.data as T;}finally{clearTimeout(timer);}
 }
 return{businesses:()=>call('crm_businesses'),query:(business,section,q={})=>call('crm_query',{target_business:business,section,...q}),command:(business,command,id,version,requestId,payload)=>call('crm_command',{target_business:business,command,entity_id:id,expected_version:version,request_id:requestId,payload})};
}
