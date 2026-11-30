/** Persistent containment shared by all tabs and the service worker. No JWT or endpoint stored. */
export interface PushDevice {
 userId:string; sessionId:string; bindingId:string;
 status:'pending'|'active'|'blocked'; serverDetached:boolean; reason?:'logout'|'identity'|'disabled';
}
const database='pereirao-push-device-v1',table='device';
export async function deviceTransaction(change?:(state:PushDevice|null)=>PushDevice|null):Promise<PushDevice|null>{
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open(database,1);
  open.onupgradeneeded=()=>open.result.createObjectStore(table);
  open.onerror=()=>reject(Error('Push safety storage unavailable'));
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction(table,change?'readwrite':'readonly'),store=tx.objectStore(table),get=store.get('current');let value:PushDevice|null=null;
   get.onsuccess=()=>{value=get.result??null;if(change){value=change(value);if(value)store.put(value,'current');else store.delete('current');}};
   tx.oncomplete=()=>{db.close();if(change){try{window.dispatchEvent(new Event('pereirao-push-safety'));if(typeof BroadcastChannel!=='undefined'){const channel=new BroadcastChannel('pereirao-push-safety');channel.postMessage('changed');channel.close();}}catch{}}resolve(value);};tx.onerror=tx.onabort=()=>{db.close();reject(Error('Push safety storage unavailable'));};
  };
 });
}
export async function deviceLock<T>(action:()=>Promise<T>):Promise<T>{
 return navigator.locks?.request? navigator.locks.request('pereirao-push-device',action):action();
}
export async function closePushNotifications(){
 const reg=await navigator.serviceWorker?.getRegistration('/');
 const notifications=await reg?.getNotifications?.();notifications?.forEach(n=>n.close());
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
  const sub=await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
  await sub?.unsubscribe();
 });
}
