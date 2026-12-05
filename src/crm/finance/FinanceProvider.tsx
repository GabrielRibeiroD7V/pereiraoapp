import{createContext,useContext,useEffect,useRef,useState,useCallback}from'react';
import type{ReactNode}from'react';
import{supabase}from'../../lib/supabase';
import{createFinanceRepository}from'./repository';
import type{FinanceRepository,FinanceEntry,FinanceCommand}from'./model';
import{crmError}from'../model';
const repository=supabase?createFinanceRepository(supabase):null,Context=createContext<FinanceRepository|null>(null);
export function FinanceProvider({children,value=repository}:{children:ReactNode;value?:FinanceRepository|null}){return <Context.Provider value={value}>{children}</Context.Provider>;}
export function useFinanceRead<T>(business:string,section:string,payload:Record<string,unknown>={},enabled=true){
 const repo=useContext(Context),body=JSON.stringify(payload),[revision,setRevision]=useState(0),key=JSON.stringify([business,section,body,revision,enabled]),[state,setState]=useState<{key:string;data?:T;error?:string}>({key:''});
 useEffect(()=>{let live=true;if(!enabled)return;const task=repo?repo.query<T>(business,section,JSON.parse(body)):Promise.reject({code:'PGRST202'});void task.then(data=>{if(live)setState({key,data});}).catch(error=>{if(live)setState({key,error:crmError(error)});});return()=>{live=false;};},[repo,business,section,body,key,enabled]);
 return{data:state.key===key?state.data:undefined,error:state.key===key?state.error:undefined,loading:enabled&&state.key!==key,refresh:useCallback(()=>setRevision(v=>v+1),[])};
}
// A transport failure can occur after the database commits. Keep the exact request
// until the RPC confirms it or returns a definitive rejection.
type FinanceAttempt = {
  command: FinanceCommand;
  id: string;
  version: number;
  request: string;
  payload: Record<string, unknown>;
};

export function useFinanceWrite(business: string) {
  const repo = useContext(Context);
  const busy = useRef(false), live = useRef(true);
  const retry = useRef<FinanceAttempt | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  async function execute(command: FinanceCommand, id: string, version: number, payload: Record<string, unknown>): Promise<FinanceEntry | null> {
    if (!repo || busy.current) return null;
    busy.current = true;
    setPending(true);
    setError('');
    const attempt = retry.current ?? { command, id, version, request: crypto.randomUUID(), payload };
    try {
      const result = await repo.command(business, attempt.command, attempt.id, attempt.version, attempt.request, attempt.payload);
      retry.current = null;
      if (live.current) setUncertain(false);
      return live.current ? result : null;
    } catch (cause) {
      const code = cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : '';
      // SQL validation, authorization and version errors reject the operation.
      // Missing codes, gateway errors, and timeouts do not prove it was rejected.
      const unknownOutcome = !/^(22|23|40|42|54|P0)[A-Z0-9]{3}$/.test(code) && code !== 'PGRST202';
      retry.current = unknownOutcome ? attempt : null;
      if (live.current) {
        setUncertain(unknownOutcome);
        setError(unknownOutcome
          ? 'Sem confirmação do servidor. Tente confirmar aqui. Se sair do formulário, confira os lançamentos antes de repetir a operação.'
          : crmError(cause));
      }
      return null;
    } finally {
      busy.current = false;
      if (live.current) setPending(false);
    }
  }

  return { execute, pending, uncertain, error };
}
