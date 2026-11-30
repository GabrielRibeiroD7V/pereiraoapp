import type { PushState } from '../messages/repository';
type Rpc = (name: string, args?: Record<string, unknown>) => Promise<{data: unknown; error: unknown}>;
const currentDevice = () => {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?: boolean}).standalone;
  if (ios && !installed) return 'install-required' as const;
  return window.isSecureContext && typeof Notification!=='undefined' && typeof PushManager!=='undefined' && 'serviceWorker' in navigator ? null : 'unsupported' as const;
};
async function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([promise, new Promise<never>((_,reject) => {timer=setTimeout(()=>reject(Error('Push timed out')),8000);})]); }
  finally {clearTimeout(timer);}
}
async function registration() {
  const existing = await navigator.serviceWorker.getRegistration('/');
  return existing?.active ? existing : bounded(navigator.serviceWorker.ready);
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
export function createPushAccess(rpc: Rpc) {
  async function control(userId: string, endpoint: string, operation: 'check'|'save'|'remove', keys?: Record<string,string>) {
    const {data,error}=await bounded(rpc('message_push_subscription_control',{expected_user:userId,push_endpoint:endpoint,operation,...(keys?{push_p256dh:keys.p256dh,push_auth:keys.auth}:{})}));
    if(error)throw error;
    if(typeof data!=='boolean')throw Error('Unconfirmed subscription');
    return data;
  }
  return {
    async pushState(userId?: string): Promise<PushState> {
      const unsupported=currentDevice();if(unsupported)return unsupported;
      if(Notification.permission==='denied')return 'denied';
      if(Notification.permission!=='granted'||!userId)return 'available';
      const subscription=await (await registration()).pushManager.getSubscription();
      if(!subscription || subscription.expirationTime!==null&&subscription.expirationTime<=Date.now())return 'available';
      const serialized=subscription.toJSON();
      if(!serialized.keys?.p256dh||!serialized.keys.auth)return 'available';
      return await control(userId,subscription.endpoint,'check',serialized.keys)?'enabled':'available';
    },
    async enablePush(userId?: string, stillCurrent: () => boolean = () => true): Promise<PushState> {
      checkOwner(userId,stillCurrent);
      const unsupported=currentDevice();if(unsupported)return unsupported;
      if(Notification.permission==='denied')return 'denied';
      // Call directly in the click's stack, before network/worker awaits (iOS).
      const permission=await (Notification.permission==='default'?Notification.requestPermission():Promise.resolve(Notification.permission));
      checkOwner(userId,stillCurrent);
      if(permission!=='granted')return permission==='denied'?'denied':'available';
      const {data:key,error}=await bounded(rpc('message_push_public_key'));
      checkOwner(userId,stillCurrent);
      if(error||typeof key!=='string')throw error??Error('Push unavailable');
      const applicationServerKey=keyBytes(key),worker=await registration();
      checkOwner(userId,stillCurrent);
      let subscription=await worker.pushManager.getSubscription();
      checkOwner(userId,stillCurrent);
      if(subscription?.expirationTime!==null&&subscription?.expirationTime!==undefined&&subscription.expirationTime<=Date.now()) {await subscription.unsubscribe();subscription=null;}
      subscription??=await bounded(worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey}));
      checkOwner(userId,stillCurrent);
      const serialized=subscription.toJSON();
      if(!serialized.endpoint||!serialized.keys?.p256dh||!serialized.keys.auth)throw Error('Invalid push subscription');
      if(!await control(userId,serialized.endpoint,'save',serialized.keys))throw Error('Unconfirmed subscription');
      checkOwner(userId,stillCurrent);
      if(!await control(userId,serialized.endpoint,'check',serialized.keys))throw Error('Unconfirmed subscription');
      checkOwner(userId,stillCurrent);
      return 'enabled';
    },
    async disablePush(userId?: string, stillCurrent: () => boolean = () => true): Promise<PushState> {
      checkOwner(userId,stillCurrent);
      const unsupported=currentDevice();if(unsupported)return unsupported;
      const subscription=await (await registration()).pushManager.getSubscription();
      checkOwner(userId,stillCurrent);
      if(subscription){
        if(await control(userId,subscription.endpoint,'remove'))throw Error('Unconfirmed removal');
        checkOwner(userId,stillCurrent);
        if(await control(userId,subscription.endpoint,'check'))throw Error('Unconfirmed removal');
        // Server preference already disabled; a browser unsubscribe failure is safe.
        await subscription.unsubscribe().catch(()=>false);
      }
      return Notification.permission==='denied'?'denied':'available';
    },
  };
}
