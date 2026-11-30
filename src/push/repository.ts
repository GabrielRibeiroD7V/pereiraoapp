import {pushDeadline as bounded} from './timeout';
import {deviceLock,deviceTransaction,blockDevice} from './device';
import type { PushState } from '../messages/repository';
type Rpc = (name: string, args?: Record<string, unknown>) => Promise<{data: unknown; error: unknown}>;
const currentDevice = () => {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?: boolean}).standalone;
  if (ios && !installed) return 'install-required' as const;
  return window.isSecureContext && typeof Notification!=='undefined' && typeof PushManager!=='undefined' && !!navigator.locks?.request && typeof indexedDB!=='undefined' && 'serviceWorker' in navigator ? null : 'unsupported' as const;
};
async function registration() {
  const existing = await bounded(navigator.serviceWorker.getRegistration('/'));
  return existing?.active ? existing : bounded(navigator.serviceWorker.ready);
}
async function secureWorker(worker:ServiceWorkerRegistration):Promise<boolean>{
 if(!worker.active?.postMessage||typeof MessageChannel==='undefined')return false;
 return new Promise(resolve=>{
  const channel=new MessageChannel();let finished=false;
  const done=(value:boolean)=>{if(finished)return;finished=true;clearTimeout(timer);channel.port1.close();channel.port2.close();resolve(value);};
  const timer=setTimeout(()=>done(false),1500);
  channel.port1.onmessage=event=>done(event.data?.pushProtocol===2);
  try{worker.active!.postMessage({type:'PEREIRAO_PUSH_PROTOCOL'},[channel.port2]);}catch{done(false);}
 });
}
function keyBytes(value: string) {
  const raw = atob((value+'='.repeat((4-value.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  if(bytes.length!==65 || bytes[0]!==4)throw Error('Invalid public VAPID key');
  return bytes;
}
function checkOwner(userId?: string, stillCurrent: () => boolean = () => true): asserts userId is string {
  if (!userId || !stillCurrent()) throw Error('Authentication changed');
}
/** Existing PushManager/VAPID infrastructure; no permission request during inspection. */
export function createPushAccess(rpc: Rpc, getSessionId:()=>Promise<string> = async()=>'' ) {
  let backendReady:boolean|undefined;
  async function control(userId: string, endpoint: string, operation: 'check'|'save'|'remove', bindingId:string, keys?: Record<string,string>) {
    const {data,error}=await bounded(rpc('message_push_device_control',{expected_user:userId,push_endpoint:endpoint,operation,push_binding:bindingId,...(keys?{push_p256dh:keys.p256dh,push_auth:keys.auth}:{})}));
    if(error)throw error;
    if(typeof data!=='boolean')throw Error('Unconfirmed subscription');
    return data;
  }
  return {
    async pushState(userId?: string): Promise<PushState> {
      const unsupported=currentDevice();if(unsupported)return unsupported;
      if(Notification.permission==='denied')return 'denied';
      if(!userId)return 'available';
      const ready=await bounded(rpc('message_push_device_ready'));
      backendReady=ready.data===true&&!ready.error;
      if(ready.error){const code=(ready.error as {code?:string}).code;if(code==='PGRST202'||code==='42883')return 'setup-required';throw ready.error;}
      if(!backendReady)return 'setup-required';
      const worker=await registration();
      if(!await secureWorker(worker)){backendReady=false;return 'setup-required';}
      if(Notification.permission!=='granted')return 'available';
      const subscription=await bounded(worker.pushManager.getSubscription());
      if(!subscription || subscription.expirationTime!==null&&subscription.expirationTime<=Date.now())return 'available';
      const serialized=subscription.toJSON();
      if(!serialized.keys?.p256dh||!serialized.keys.auth)return 'available';
      const state=await deviceTransaction();
      if(state?.status!=='active'||state.userId!==userId||state.sessionId!==await bounded(getSessionId()))return 'available';
      return await control(userId,subscription.endpoint,'check',state.bindingId,serialized.keys)?'enabled':'available';
    },
    async enablePush(userId?: string, stillCurrent: () => boolean = () => true): Promise<PushState> {
      checkOwner(userId,stillCurrent);
      const unsupported=currentDevice();if(unsupported)return unsupported;
      if(backendReady===false)return 'setup-required';
      if(Notification.permission==='denied')return 'denied';
      // Call directly in the click's stack, before network/worker awaits (iOS).
      const permission=await (Notification.permission==='default'?Notification.requestPermission():Promise.resolve(Notification.permission));
      checkOwner(userId,stillCurrent);
      if(permission!=='granted')return permission==='denied'?'denied':'available';
      return deviceLock(async()=>{
      checkOwner(userId,stillCurrent);
      const sessionId=await bounded(getSessionId());if(!sessionId)throw Error('Active session required');
      const prior=await deviceTransaction();
      if(prior?.status==='blocked'&&prior.sessionId===sessionId&&prior.reason!=='disabled')throw Error('Logout cleanup pending');
      const bindingId=crypto.randomUUID();
      await deviceTransaction(()=>({userId,sessionId,bindingId,status:'pending',serverDetached:false}));
      const {data:key,error}=await bounded(rpc('message_push_public_key'));
      checkOwner(userId,stillCurrent);
      if(error||typeof key!=='string')throw error??Error('Push unavailable');
      const applicationServerKey=keyBytes(key),worker=await registration();
      if(!await secureWorker(worker))throw Error('Service worker update required');
      checkOwner(userId,stillCurrent);
      let subscription=await bounded(worker.pushManager.getSubscription());
      checkOwner(userId,stillCurrent);
      if(subscription?.expirationTime!==null&&subscription?.expirationTime!==undefined&&subscription.expirationTime<=Date.now()) {await subscription.unsubscribe();subscription=null;}
      subscription??=await bounded(worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey}));
      checkOwner(userId,stillCurrent);
      const serialized=subscription.toJSON();
      if(!serialized.endpoint||!serialized.keys?.p256dh||!serialized.keys.auth)throw Error('Invalid push subscription');
      if(!await control(userId,serialized.endpoint,'save',bindingId,serialized.keys))throw Error('Unconfirmed subscription');
      checkOwner(userId,stillCurrent);
      if(!await control(userId,serialized.endpoint,'check',bindingId,serialized.keys))throw Error('Unconfirmed subscription');
      checkOwner(userId,stillCurrent);
      let committed=false;
      await deviceTransaction(state=>{checkOwner(userId,stillCurrent);if(state?.bindingId!==bindingId||state.status!=='pending')return state;committed=true;return {...state,status:'active'};});
      if(!committed)throw Error('Authentication changed');
      return 'enabled' as const;
      });
    },
    async disablePush(userId?: string, stillCurrent: () => boolean = () => true): Promise<PushState> {
      checkOwner(userId,stillCurrent);
      return deviceLock(async()=>{
        checkOwner(userId,stillCurrent);
        const sessionId=await bounded(getSessionId());
        const original=await deviceTransaction();
        checkOwner(userId,stillCurrent);
        if(original&&(original.userId!==userId||original.sessionId!==sessionId))throw Error('Authentication changed');
        const marker={...(original??{userId,sessionId,bindingId:crypto.randomUUID()}),status:'blocked' as const,serverDetached:original?.serverDetached??false,reason:'disabled' as const};
        await deviceTransaction(current=>{
          checkOwner(userId,stillCurrent);
          if(current?.bindingId!==original?.bindingId)throw Error('Device changed');
          return marker;
        });
        // Containment precedes remote writes; notification enumeration must not hold the action forever.
        await blockDevice(userId,sessionId,'disabled');
        checkOwner(userId,stillCurrent);
        const worker='serviceWorker' in navigator?await bounded(navigator.serviceWorker.getRegistration('/')):undefined;
        const subscription=worker?await bounded(worker.pushManager.getSubscription()):null;
        checkOwner(userId,stillCurrent);
        if(!subscription){
          if(original&&!original.serverDetached)throw Error('Server removal unconfirmed: browser subscription missing');
          await deviceTransaction(current=>current?.bindingId===marker.bindingId?{...current,serverDetached:true}:current);
          return typeof Notification!=='undefined'&&Notification.permission==='denied'?'denied' as const:'available' as const;
        }
        // v2 returns existence AFTER the operation: false means this binding is absent.
        if(original){
          if(await control(userId,subscription.endpoint,'remove',original.bindingId))throw Error('Unconfirmed removal');
          checkOwner(userId,stillCurrent);
          if(await control(userId,subscription.endpoint,'check',original.bindingId))throw Error('Unconfirmed removal');
        }
        {
          const removed=await bounded(rpc('message_push_subscription_control',{expected_user:userId,push_endpoint:subscription.endpoint,operation:'remove'}));
          if(removed.error||removed.data!==false)throw removed.error??Error('Unconfirmed removal');
        }
        checkOwner(userId,stillCurrent);
        // A stale/missing local binding must not hide an owned legacy or differently bound endpoint.
        const remaining=await bounded(rpc('message_push_subscription_control',{expected_user:userId,push_endpoint:subscription.endpoint,operation:'check'}));
        if(remaining.error||remaining.data!==false)throw remaining.error??Error('Unconfirmed endpoint removal');
        checkOwner(userId,stillCurrent);
        if(!worker||!await secureWorker(worker))throw Error('Service worker update required');
        checkOwner(userId,stillCurrent);
        await deviceTransaction(current=>{
          checkOwner(userId,stillCurrent);
          if(current?.bindingId!==marker.bindingId)throw Error('Device changed');
          return {...current,serverDetached:true};
        });
        // No native unsubscribe here: server removal + blocked worker are confirmed.
        // Retain this browser subscription for explicit reactivation, avoiding a pending iOS unsubscribe race.
        return Notification.permission==='denied'?'denied' as const:'available' as const;
      });
    },
  };
}
