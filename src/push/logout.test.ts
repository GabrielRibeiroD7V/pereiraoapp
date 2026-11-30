import {beforeEach,afterEach,expect,it,vi} from 'vitest';
import {IDBFactory} from 'fake-indexeddb';
import {detachPushOnLogout} from './logout';
import {deviceTransaction,reconcilePushIdentity} from './device';
const uid='00000000-0000-4000-8000-000000000001',sid='00000000-0000-4000-8000-000000000002';
const token='header.'+btoa(JSON.stringify({session_id:sid}))+'.signature';
beforeEach(()=>{vi.stubGlobal('indexedDB',new IDBFactory());});
afterEach(()=>{vi.unstubAllGlobals();});
async function fixture(){
 const unsubscribe=vi.fn(async()=>true),close=vi.fn();
 vi.stubGlobal('navigator',{serviceWorker:{getRegistration:vi.fn(async()=>({pushManager:{getSubscription:vi.fn(async()=>({endpoint:'https://fcm.googleapis.com/own-device',unsubscribe}))},getNotifications:async()=>[{close}]}))}});
 await deviceTransaction(()=>({userId:uid,sessionId:sid,bindingId:'current-binding',status:'active',serverDetached:false}));
 const rpc=vi.fn(async()=>({data:false,error:null}));return{unsubscribe,close,rpc};
}
it('blocks persistently before RPC and confirms only this device removal before logout',async()=>{const f=await fixture();f.rpc.mockImplementation(async()=>{expect((await deviceTransaction())?.status).toBe('blocked');return{data:false,error:null};});await detachPushOnLogout(uid,token,f.rpc);expect(f.rpc).toHaveBeenCalledTimes(2);expect(f.rpc).toHaveBeenCalledWith('message_push_device_control',expect.objectContaining({expected_user:uid,push_binding:'current-binding',operation:'remove'}));expect(f.unsubscribe).toHaveBeenCalledOnce();expect(f.close).toHaveBeenCalledOnce();expect(await deviceTransaction()).toMatchObject({status:'blocked',serverDetached:true,reason:'logout'});});
it('retains offline containment without claiming server removal and still unsubscribes',async()=>{const f=await fixture();f.rpc.mockRejectedValue(Error('offline'));await detachPushOnLogout(uid,token,f.rpc);expect(f.unsubscribe).toHaveBeenCalledOnce();expect(await deviceTransaction()).toMatchObject({status:'blocked',serverDetached:false});});
it('stays blocked when both server and native unsubscribe fail',async()=>{const f=await fixture();f.rpc.mockRejectedValue(Error('offline'));f.unsubscribe.mockRejectedValue(Error('offline'));await detachPushOnLogout(uid,token,f.rpc);expect(await deviceTransaction()).toMatchObject({status:'blocked',serverDetached:false});});
it('session expiry from another tab blocks the shared persistent device and unsubscribes',async()=>{const f=await fixture();await reconcilePushIdentity('','');expect(await deviceTransaction()).toMatchObject({status:'blocked'});expect(f.unsubscribe).toHaveBeenCalledOnce();});
it('stale auth cleanup cannot revoke a newly activated account',async()=>{const f=await fixture();await deviceTransaction(()=>({userId:'new-user',sessionId:'new-session',bindingId:'new-binding',status:'active',serverDetached:false}));await detachPushOnLogout(uid,token,f.rpc);expect(await deviceTransaction()).toMatchObject({userId:'new-user',bindingId:'new-binding',status:'active'});expect(f.unsubscribe).not.toHaveBeenCalled();});
it('stores a blocked marker for a legacy subscription when no device record exists',async()=>{const f=await fixture();await deviceTransaction(()=>null);f.rpc.mockRejectedValue(Error('offline'));await detachPushOnLogout(uid,token,f.rpc);expect(await deviceTransaction()).toMatchObject({userId:uid,status:'blocked',serverDetached:false,reason:'logout'});expect(f.unsubscribe).toHaveBeenCalledOnce();});
it('does not drop a live binding on a normal page re-open in the same session',async()=>{const f=await fixture();await reconcilePushIdentity(uid,sid);expect(await deviceTransaction()).toMatchObject({status:'active'});expect(f.unsubscribe).not.toHaveBeenCalled();});
it('requests local SDK signout only after persistent containment and server cleanup',async()=>{
 const f=await fixture();
 const {createAuthGateway}=await import('../auth/supabaseAuthGateway');
 const signOut=vi.fn(async(options:unknown)=>{expect(options).toEqual({scope:'local'});expect((await deviceTransaction())?.status).toBe('blocked');expect(f.unsubscribe).toHaveBeenCalled();return{error:null};});
 const client={auth:{getSession:async()=>({data:{session:{user:{id:uid},access_token:token}}}),signOut},rpc:f.rpc};
 await createAuthGateway(client as never,()=>location.origin).signOut();expect(signOut).toHaveBeenCalledOnce();
});
it('the installed real SDK clears local auth offline without signing out a second device',async()=>{
 const f=await fixture();const {createClient}=await import('@supabase/supabase-js');const {createAuthGateway}=await import('../auth/supabaseAuthGateway');
 const urls:string[]=[];const user={id:uid,aud:'authenticated',role:'authenticated',email:'push-local@example.invalid',user_metadata:{},app_metadata:{},created_at:new Date().toISOString()};
 const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(input:RequestInfo|URL)=>{const url=String(input);urls.push(url);return new Response(JSON.stringify(url.includes('/logout')?{message:'Network test unavailable'}:url.includes('/user')?user:false),{status:url.includes('/logout')?503:200,headers:{'Content-Type':'application/json'}});}}};
 const one=createClient('https://example.supabase.co','sb_publishable_fixture',options),two=createClient('https://example.supabase.co','sb_publishable_fixture',{...options,auth:{...options.auth,storageKey:'other-local-fixture-device'}});
 const encode=(value:string)=>btoa(value).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
 const jwt=(session:string)=>encode(JSON.stringify({alg:'HS256',typ:'JWT'}))+'.'+encode(JSON.stringify({sub:uid,aud:'authenticated',role:'authenticated',session_id:session,exp:Math.floor(Date.now()/1000)+3600}))+'.'+encode('local-test-signature');
 expect((await one.auth.setSession({access_token:jwt(sid),refresh_token:'local-refresh-fixture'})).error).toBeNull();
 expect((await two.auth.setSession({access_token:jwt('other-session'),refresh_token:'other-refresh-fixture'})).error).toBeNull();
 expect((await one.auth.getSession()).data.session).not.toBeNull();
 expect((await two.auth.getSession()).data.session).not.toBeNull();
 const gateway=createAuthGateway(one as never,()=>location.origin);await gateway.signOut();
 expect((await one.auth.getSession()).data.session).toBeNull();expect((await two.auth.getSession()).data.session).not.toBeNull();expect(urls.some(u=>u.includes('/logout?scope=local'))).toBe(true);expect(f.unsubscribe).toHaveBeenCalled();
});
it('a denied BroadcastChannel cannot prevent persistent containment or logout',async()=>{const f=await fixture();vi.stubGlobal('BroadcastChannel',class {constructor(){throw Error('blocked');}});await detachPushOnLogout(uid,token,f.rpc);expect(await deviceTransaction()).toMatchObject({status:'blocked',serverDetached:true});expect(f.unsubscribe).toHaveBeenCalledOnce();});
