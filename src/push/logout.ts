import {blockDevice,deviceLock,deviceTransaction,sessionIdentity} from './device';
type Rpc=(name:string,args?:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
export async function pushTimeout<T>(promise:PromiseLike<T>,ms=3500):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Push cleanup timed out')),ms);})]);}finally{clearTimeout(timer);}}
/** Block first, remove only this binding while JWT is valid, then unsubscribe even offline. */
export async function detachPushOnLogout(userId:string,accessToken:string|undefined,rpc:Rpc){
 if(!('serviceWorker' in navigator))return;
 await deviceLock(async()=>{
  let sessionId=sessionIdentity(accessToken);
  const before=await deviceTransaction().catch(()=>null);
  if(!userId&&before){userId=before.userId;sessionId=before.sessionId;}
  if(before&&(before.userId!==userId||sessionId&&before.sessionId!==sessionId))return;
  const state=await blockDevice(userId||undefined,sessionId||undefined,'logout').catch(()=>null);
  const registration=await pushTimeout(navigator.serviceWorker.getRegistration('/'));
  const subscription=await pushTimeout(registration?.pushManager.getSubscription()??Promise.resolve(null));
  if(!subscription)return;
  let marker=state;
  if(!marker){marker={userId,sessionId,bindingId:crypto.randomUUID(),status:'blocked',serverDetached:false,reason:'logout'};await deviceTransaction(current=>current??marker).catch(()=>{});}
  let detached=false;
  try{
   const args=state?{expected_user:userId,push_endpoint:subscription.endpoint,push_binding:state.bindingId}:{expected_user:userId,push_endpoint:subscription.endpoint};
   const name=state?'message_push_device_control':'message_push_subscription_control';
   for(const operation of ['remove','check']){
    const result=await pushTimeout(rpc(name,{...args,operation}));if(result.error||result.data!==false)throw Error('Removal unconfirmed');
   }
   detached=true;
  }catch{/* Retain blocked state; never represent an offline removal as confirmed. */}
  finally{
   if(marker)await deviceTransaction(current=>current?.bindingId===marker.bindingId?{...current,status:'blocked',serverDetached:detached}:current).catch(()=>{});
   await pushTimeout(subscription.unsubscribe()).catch(()=>false);
  }
 });
}
