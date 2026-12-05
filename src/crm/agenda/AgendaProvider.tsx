import{createContext,useContext,useEffect,useRef,useState,useCallback}from'react';
import type{ReactNode}from'react';
import{supabase}from'../../lib/supabase';
import{createAgendaRepository}from'./repository';
import type{AgendaRepository,SaveResult}from'./model';
import{crmError}from'../model';
import{useReturnRevision}from'../../hooks/useReturnRevision';
const repository=supabase?createAgendaRepository(supabase):null,Context=createContext<AgendaRepository|null>(null);
export function AgendaProvider({children,value=repository}:{children:ReactNode;value?:AgendaRepository|null}){return <Context.Provider value={value}>{children}</Context.Provider>;}
export function useAgendaRead<T>(business:string,section:string,payload:Record<string,unknown>={},enabled=true){
 const returnRevision=useReturnRevision(),resume=section==='list'||section==='history'?returnRevision:0,repo=useContext(Context),body=JSON.stringify(payload),[revision,setRevision]=useState(0),key=JSON.stringify([business,section,body,revision,enabled]),[state,setState]=useState<{key:string;data?:T;error?:string}>({key:''});
 useEffect(()=>{let live=true;if(!enabled)return;const task=repo?repo.query<T>(business,section,JSON.parse(body)):Promise.reject({code:'PGRST202'});void task.then(data=>{if(live)setState({key,data});}).catch(error=>{if(live)setState({key,error:crmError(error)});});return()=>{live=false;};},[repo,business,section,body,key,enabled,resume]);
 return{data:state.key===key?state.data:undefined,error:state.key===key?state.error:undefined,loading:enabled&&state.key!==key,refresh:useCallback(()=>setRevision(v=>v+1),[])};
}
export function useAgendaWrite(business:string){
 const repo=useContext(Context),busy=useRef(false),live=useRef(true),receipt=useRef<{body:string;id:string}|null>(null),[pending,setPending]=useState(false),[error,setError]=useState('');
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 async function execute(command:'save'|'status',id:string,version:number,payload:Record<string,unknown>):Promise<SaveResult|null>{if(!repo||busy.current)return null;busy.current=true;setPending(true);setError('');const body=JSON.stringify([business,command,id,version,payload]);if(receipt.current?.body!==body)receipt.current={body,id:crypto.randomUUID()};try{const result=await repo.command(business,command,id,version,receipt.current.id,payload);return live.current?result:null;}catch(cause){if(live.current)setError(crmError(cause));return null;}finally{busy.current=false;if(live.current)setPending(false);}}
 return{execute,pending,error};
}
