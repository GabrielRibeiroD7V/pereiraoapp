import {useReturnRevision} from '../hooks/useReturnRevision';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useCrm} from './CrmProvider';
import type {Command,Query} from './model';
import {crmError} from './model';
export function useCrmRead<T>(business:string,section:string,query:Query={},enabled=true){
 const resume=useReturnRevision();
 const repo=useCrm(),serialized=JSON.stringify(query),[revision,setRevision]=useState(0),key=`${business}/${section}/${serialized}/${revision}/${enabled}`;
 const [state,setState]=useState<{key:string;data?:T;error?:string}>({key:''});
 useEffect(()=>{let live=true;if(!enabled)return;if(!repo){setState({key,error:'Minha Gestão está indisponível neste momento.'});return;}
 const task=section==='businesses'?repo.businesses() as Promise<T>:repo.query<T>(business,section,JSON.parse(serialized));
 void task.then(data=>{if(live)setState({key,data});}).catch(error=>{if(live)setState({key,error:crmError(error)});});return()=>{live=false;};
 },[repo,business,section,serialized,key,enabled,resume]);
 return{data:state.key===key?state.data:undefined,error:state.key===key?state.error:undefined,loading:enabled&&state.key!==key,refresh:useCallback(()=>setRevision(n=>n+1),[])};
}
export function useCrmWrite(business:string){
 const repo=useCrm(),busy=useRef(false),live=useRef(true),receipt=useRef<{body:string;id:string}|null>(null),[pending,setPending]=useState(false),[error,setError]=useState('');
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 async function execute<T>(command:Command,id:string,version:number,payload:Record<string,unknown>):Promise<T|null>{
  if(!repo||busy.current)return null;busy.current=true;setPending(true);setError('');
  const body=JSON.stringify([business,command,id,version,payload]);if(receipt.current?.body!==body)receipt.current={body,id:crypto.randomUUID()};
  try{const result=await repo.command<T>(business,command,id,version,receipt.current.id,payload);return live.current?result:null;}
  catch(cause){if(live.current)setError(crmError(cause));return null;}
  finally{busy.current=false;if(live.current)setPending(false);}
 }
 return{execute,pending,error};
}
