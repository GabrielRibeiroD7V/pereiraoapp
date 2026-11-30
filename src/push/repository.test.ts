import {IDBFactory} from 'fake-indexeddb';
import {deviceTransaction} from './device';
beforeEach(()=>{vi.stubGlobal('indexedDB',new IDBFactory());});
import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest';
import {createPushAccess} from './repository';
const uid='00000000-0000-4000-8000-000000000901';
afterEach(()=>{vi.unstubAllGlobals();});
function fixture(permission:NotificationPermission='default',ios=false,installed=true){
 let subscription:PushSubscription|null=null,bound=false;
 const item={endpoint:'https://fcm.googleapis.com/push/fixture',expirationTime:null,toJSON:()=>({endpoint:'https://fcm.googleapis.com/push/fixture',keys:{p256dh:'P'.repeat(88),auth:'A'.repeat(24)}}),unsubscribe:vi.fn(async()=>{subscription=null;return true;})} as unknown as PushSubscription;
 const pushManager={getSubscription:vi.fn(async()=>subscription),subscribe:vi.fn(async()=>{subscription=item;return item;})};
 const registration={active:{postMessage:(_data:unknown,ports:MessagePort[])=>ports[0]!.postMessage({pushProtocol:2})},pushManager};
 const notification={permission,requestPermission:vi.fn(async()=>{notification.permission='granted';return 'granted' as const;})};
 vi.stubGlobal('isSecureContext',true);vi.stubGlobal('Notification',notification);vi.stubGlobal('PushManager',class {});vi.stubGlobal('matchMedia',()=>({matches:installed}));
 vi.stubGlobal('navigator',{locks:{request:async(_name:string,action:()=>Promise<unknown>)=>action()},userAgent:ios?'iPhone':'desktop',maxTouchPoints:0,serviceWorker:{getRegistration:vi.fn(async()=>registration),ready:Promise.resolve(registration)}});
 const rpc=vi.fn(async(name:string,args?:Record<string,unknown>):Promise<{data:unknown;error:unknown}>=>{
  if(name==='message_push_device_ready')return{data:true,error:null};
  if(name==='message_push_public_key')return{data:btoa(String.fromCharCode(4)+'\0'.repeat(64)),error:null};
  if(args?.operation==='save')bound=true;if(args?.operation==='remove')bound=false;
  return{data:bound,error:null};
 });
 const access=createPushAccess(rpc,async()=>'session-test');
 return{access,rpc,notification,pushManager,item,setSubscription(){subscription=item;},setBound(){bound=true;}};
}
describe('Push registration uses the authenticated server confirmation',()=>{
 it('does not treat granted permission or a browser-only subscription as enabled',async()=>{const f=fixture('granted');expect(await f.access.pushState(uid)).toBe('available');f.setSubscription();expect(await f.access.pushState(uid)).toBe('available');expect(f.notification.requestPermission).not.toHaveBeenCalled();});
 it('requests from the click before awaits, saves for expected user and confirms before enabled',async()=>{const f=fixture();const task=f.access.enablePush(uid);expect(f.notification.requestPermission).toHaveBeenCalledOnce();expect(f.rpc).not.toHaveBeenCalled();expect(await task).toBe('enabled');expect(f.rpc.mock.calls.map(c=>c[1]?.operation)).toEqual([undefined,'save','check']);expect(f.rpc).toHaveBeenCalledWith('message_push_device_control',expect.objectContaining({expected_user:uid,operation:'save'}));expect(await f.access.pushState(uid)).toBe('enabled');});
 it('never prompts again when denied',async()=>{const f=fixture('denied');expect(await f.access.enablePush(uid)).toBe('denied');expect(f.notification.requestPermission).not.toHaveBeenCalled();expect(f.rpc).not.toHaveBeenCalled();});
 it('does not classify a dismissed native prompt as denial',async()=>{const f=fixture();f.notification.requestPermission.mockResolvedValueOnce('default' as 'granted');expect(await f.access.enablePush(uid)).toBe('available');expect(f.rpc).not.toHaveBeenCalled();});
 it('does not prompt or subscribe without a legitimate user',async()=>{const f=fixture();await expect(f.access.enablePush()).rejects.toThrow('Authentication');expect(f.notification.requestPermission).not.toHaveBeenCalled();expect(f.rpc).not.toHaveBeenCalled();});
 it('blocks iPhone browser before install even if APIs are present',async()=>{const f=fixture('default',true,false);expect(await f.access.pushState(uid)).toBe('install-required');expect(await f.access.enablePush(uid)).toBe('install-required');expect(f.notification.requestPermission).not.toHaveBeenCalled();});
 it('supports the installed iPhone only with actual APIs',async()=>{const f=fixture('default',true,true);expect(await f.access.enablePush(uid)).toBe('enabled');vi.stubGlobal('PushManager',undefined);delete (window as unknown as {PushManager?:unknown}).PushManager;expect(await f.access.pushState(uid)).toBe('unsupported');});
 it.each(['save','check'])('does not report success if %s persistence confirmation fails',async operation=>{const f=fixture('granted');f.rpc.mockImplementation(async(name,args)=>name==='message_push_public_key'?{data:btoa(String.fromCharCode(4)+'\0'.repeat(64)),error:null}:{data:args?.operation!==operation,error:null});await expect(f.access.enablePush(uid)).rejects.toThrow('Unconfirmed');});
 it('keeps a missing RPC/network problem retryable instead of claiming enabled',async()=>{const f=fixture('granted');f.setSubscription();await deviceTransaction(()=>({userId:uid,sessionId:'session-test',bindingId:'binding',status:'active',serverDetached:false}));f.rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}});expect(await f.access.pushState(uid)).toBe('setup-required');expect(await f.access.enablePush(uid)).toBe('setup-required');expect(f.notification.requestPermission).not.toHaveBeenCalled();});
 it('reuses a valid subscription without creating duplicates or reprompting',async()=>{const f=fixture('granted');f.setSubscription();await f.access.enablePush(uid);expect(f.pushManager.subscribe).not.toHaveBeenCalled();expect(f.notification.requestPermission).not.toHaveBeenCalled();});
 it('does not save after the account changes during permission',async()=>{const f=fixture();let current=true;const task=f.access.enablePush(uid,()=>current);current=false;await expect(task).rejects.toThrow('Authentication changed');expect(f.rpc).not.toHaveBeenCalled();});
 it('verifies removal at the server before disabling the local device',async()=>{const f=fixture('granted');f.setSubscription();f.setBound();await deviceTransaction(()=>({userId:uid,sessionId:'session-test',bindingId:'binding',status:'active',serverDetached:false}));expect(await f.access.disablePush(uid)).toBe('available');expect(f.rpc.mock.calls.map(c=>c[1]?.operation)).toEqual(['remove','check']);expect(f.item.unsubscribe).toHaveBeenCalledOnce();});
 it('keeps retry available if removal did not persist',async()=>{const f=fixture('granted');f.setSubscription();await deviceTransaction(()=>({userId:uid,sessionId:'session-test',bindingId:'binding',status:'active',serverDetached:false}));f.rpc.mockResolvedValue({data:true,error:null});await expect(f.access.disablePush(uid)).rejects.toThrow('Unconfirmed removal');expect(f.item.unsubscribe).not.toHaveBeenCalled();});
});

it('checks current browser keys as well as account ownership',async()=>{const f=fixture('granted');f.setSubscription();await deviceTransaction(()=>({userId:uid,sessionId:'session-test',bindingId:'binding',status:'active',serverDetached:false}));await f.access.pushState(uid);expect(f.rpc).toHaveBeenCalledWith('message_push_device_control',expect.objectContaining({operation:'check',push_p256dh:'P'.repeat(88),push_auth:'A'.repeat(24)}));});
it('does not prompt or report enabled while the active service worker is from the old protocol',async()=>{const f=fixture();const reg=await navigator.serviceWorker.getRegistration('/');Object.assign(reg!.active!,{postMessage:undefined});expect(await f.access.pushState(uid)).toBe('setup-required');expect(await f.access.enablePush(uid)).toBe('setup-required');expect(f.notification.requestPermission).not.toHaveBeenCalled();});
