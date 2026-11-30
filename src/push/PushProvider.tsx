import {reconcilePushIdentity} from './device';
import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {useAuth} from '../auth/AuthProvider';
import {useMessages} from '../messages/MessagesProvider';
import type {PushState} from '../messages/repository';
import {useReturnRevision} from '../hooks/useReturnRevision';
type State=PushState|'loading'|'error';
const Context=createContext({state:'unsupported' as State,pending:false,userId:'',failedAction:null as 'enable'|'disable'|null,enable:async()=>{},disable:async()=>{},refresh:()=>{}});
export function PushProvider({children}:{children:ReactNode}) {
  const repository=useMessages(),{session,loading:authLoading}=useAuth(),userId=session?.user.id??'',owner=useRef(userId),version=useRef(0),lock=useRef(false);
  owner.current=userId;
  const [result,setResult]=useState<{owner:string;state:State;failedAction?:'enable'|'disable'}>({owner:userId,state:'loading'}),[pending,setPending]=useState(false);
  const resume=useReturnRevision(),sessionId=session?.pushSessionId??'',sessionOwner=useRef(sessionId);
  sessionOwner.current=sessionId;
  useEffect(()=>{if(authLoading)return;void reconcilePushIdentity(userId,session?.pushSessionId??'').catch(()=>{});},[userId,session?.pushSessionId,authLoading]);
  const refresh=useCallback(()=>{
    if(lock.current)return;
    const epoch=++version.current;
    setResult({owner:userId,state:'loading'});
    if(!repository?.pushState){setResult({owner:userId,state:'unsupported'});return;}
    void repository.pushState(userId||undefined).then(state=>{if(version.current===epoch&&owner.current===userId&&sessionOwner.current===sessionId)setResult({owner:userId,state});}).catch(()=>{if(version.current===epoch&&owner.current===userId&&sessionOwner.current===sessionId)setResult({owner:userId,state:'error'});});
  },[repository,userId,sessionId]);
  useEffect(()=>{lock.current=false;setPending(false);refresh();return()=>{version.current++;};},[refresh]);
  useEffect(()=>{if(resume&&!lock.current)refresh();},[resume,refresh]);
  useEffect(()=>{
    window.addEventListener('pereirao-push-safety',refresh);
    let channel:BroadcastChannel|undefined;
    try{if(typeof BroadcastChannel!=='undefined'){channel=new BroadcastChannel('pereirao-push-safety');channel.onmessage=refresh;}}catch{}
    return()=>{window.removeEventListener('pereirao-push-safety',refresh);channel?.close();};
  },[refresh]);
  useEffect(()=>{if(result.owner!==userId||result.state!=='enabled')return;const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh();},60000);return()=>clearInterval(timer);},[result.owner,result.state,userId,refresh]);
  async function change(enabled:boolean) {
    if(!userId||lock.current||!repository)return;
    const action=enabled?repository.enablePush:repository.disablePush;if(!action)return;
    const epoch=++version.current;lock.current=true;setPending(true);
    if(!enabled)try{localStorage.setItem(`pereirao.push.optout.v1.${userId}`,'true');}catch{}
    try {
      const state=await action(userId,()=>owner.current===userId&&sessionOwner.current===sessionId&&version.current===epoch);
      if(owner.current!==userId||sessionOwner.current!==sessionId||version.current!==epoch)return;
      setResult({owner:userId,state});
      if(enabled&&state==='enabled')try{localStorage.removeItem(`pereirao.push.optout.v1.${userId}`);}catch{}
      if(!enabled&&state!=='enabled')try{localStorage.setItem(`pereirao.push.optout.v1.${userId}`,'true');}catch{}
    }catch{if(owner.current===userId&&sessionOwner.current===sessionId&&version.current===epoch)setResult({owner:userId,state:'error',failedAction:enabled?'enable':'disable'});}
    finally{if(owner.current===userId&&sessionOwner.current===sessionId&&version.current===epoch){lock.current=false;setPending(false);}}
  }
  return <Context.Provider value={{state:result.owner===userId?result.state:'loading',pending,userId,failedAction:result.owner===userId?result.failedAction??null:null,enable:()=>change(true),disable:()=>change(false),refresh}}>{children}</Context.Provider>;
}
export const usePush=()=>useContext(Context);
