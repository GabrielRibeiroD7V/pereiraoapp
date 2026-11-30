import {pushDeadline} from './timeout';
/** Persistent containment shared by all tabs and the service worker. No JWT or endpoint stored. */
export interface PushDevice {
 userId:string; sessionId:string; bindingId:string;
 status:'pending'|'active'|'blocked'; serverDetached:boolean; reason?:'logout'|'identity'|'disabled';
}
const database='pereirao-push-device-v1',table='device';
export async function deviceTransaction(change?:(state:PushDevice|null)=>PushDevice|null):Promise<PushDevice|null>{
 return new Promise((resolve,reject)=>{
  let finished=false,db:IDBDatabase|undefined,tx:IDBTransaction|undefined;
  const fail=()=>{if(finished)return;finished=true;clearTimeout(timer);try{tx?.abort();}catch{}db?.close();reject(Error('Push safety storage unavailable'));};
  const timer=setTimeout(fail,8000);
  let open:IDBOpenDBRequest;
  try{open=indexedDB.open(database,1);}catch{fail();return;}
  open.onupgradeneeded=()=>{if(!finished)open.result.createObjectStore(table);};
  open.onerror=open.onblocked=fail;
  open.onsuccess=()=>{
   db=open.result;if(finished){db.close();return;}
   try{
    tx=db.transaction(table,change?'readwrite':'readonly');const store=tx.objectStore(table),get=store.get('current');let value:PushDevice|null=null;
    get.onsuccess=()=>{if(finished)return;try{value=get.result??null;if(change){value=change(value);if(value)store.put(value,'current');else store.delete('current');}}catch{fail();}};
    tx.oncomplete=()=>{if(finished)return;finished=true;clearTimeout(timer);db!.close();if(change){try{window.dispatchEvent(new Event('pereirao-push-safety'));if(typeof BroadcastChannel!=='undefined'){const channel=new BroadcastChannel('pereirao-push-safety');channel.postMessage('changed');channel.close();}}catch{}}resolve(value);};
    tx.onerror=tx.onabort=fail;
   }catch{fail();}
  };
 });
}
export async function deviceLock<T>(action:()=>Promise<T>):Promise<T>{
 if(!navigator.locks?.request)return action();
 const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),4000);
 try{return await navigator.locks.request('pereirao-push-device',{signal:abort.signal},()=>{clearTimeout(timer);return action();});}
 finally{clearTimeout(timer);}
}
export async function closePushNotifications(){
 const reg=await pushDeadline(navigator.serviceWorker?.getRegistration('/')??Promise.resolve(undefined),1500);
 const notifications=await pushDeadline(reg?.getNotifications?.()??Promise.resolve([]),1500);notifications?.forEach(n=>n.close());
}
export function sessionIdentity(accessToken:string|undefined):string {
 try{const data=JSON.parse(atob(accessToken!.split('.')[1]!.replace(/-/g,'+').replace(/_/g,'/')));return typeof data.session_id==='string'?data.session_id:'';}catch{return '';}
}
export async function blockDevice(userId?:string,sessionId?:string,reason:PushDevice['reason']='identity'){
 let blocked:PushDevice|null=null;
 await deviceTransaction(state=>{if(!state||userId&&state.userId!==userId||sessionId&&state.sessionId!==sessionId)return state;blocked=state.status==='blocked'?{...state,reason:reason==='logout'?'logout':state.reason}:{...state,status:'blocked',serverDetached:false,reason};return blocked;});
 if(blocked)await closePushNotifications().catch(()=>{});return blocked as PushDevice|null;
}
let identityRevision=0;
export async function reconcilePushIdentity(userId:string,sessionId:string){
 const revision=++identityRevision;
 if(typeof indexedDB==='undefined'||!('serviceWorker' in navigator))return;
 await deviceLock(async()=>{
  const state=await deviceTransaction();if(revision!==identityRevision||!state||state.userId===userId&&state.sessionId===sessionId)return;
  await blockDevice(state.userId,state.sessionId);
  const sub=await pushDeadline((await pushDeadline(navigator.serviceWorker.getRegistration('/')))?.pushManager.getSubscription()??Promise.resolve(null));
  // Keep the lock until native cleanup settles; a late unsubscribe must not cancel a new binding.
  if(sub)await sub.unsubscribe();
 });
}
