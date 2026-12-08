/* Gerado por scripts/build-pwa.mjs; não contém dados dinâmicos ou credenciais. */
const CACHE_PREFIX = 'pereirao-static-';
const VERSION = '__PWA_VERSION__';
const CACHE_NAME = CACHE_PREFIX + VERSION;
const clientVersions = new Map();
const STATIC_ASSETS = __STATIC_ASSETS__;
const ALLOWED = new Set(STATIC_ASSETS);
// Não disputa rede com a abertura nem baixa todas as rotas lazy.
// JS/CSS são estáticos permitidos, mas entram no cache somente quando requisitados.
const PRECACHE_ASSETS = STATIC_ASSETS.filter(path => !path.startsWith('/assets/'));
const OFFLINE = '/offline.html';
function validStatic(response, path) {
  const mime = response.headers.get('Content-Type') || '';
  const expected = path.endsWith('.html') ? 'text/html' : path.endsWith('.css') ? 'text/css' : path.endsWith('.png') ? 'image/png' : path.endsWith('.woff2') ? 'font/woff2' : '(?:text|application)/javascript';
  return response.ok && !response.redirected && new RegExp('^' + expected + '(?:;|$)', 'i').test(mime);
}
async function staticResponse(request, path) {
  const cache = await caches.open(CACHE_NAME);
  const stored = await cache.match(path);
  if (stored) return stored;
  const response = await fetch(request);
  if (validStatic(response, path)) await cache.put(path, response.clone());
  return response;
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      await Promise.all(PRECACHE_ASSETS.map(async path => {
        const response = await fetch(new Request(new URL(path, self.location.origin), { cache: 'reload', credentials: 'same-origin', redirect: 'error' }));
        if (!validStatic(response, path)) throw new Error('Static asset unavailable');
        await cache.put(path, response);
      }));
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
  // Uma atualização permanece waiting até a confirmação do usuário.
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Não apaga chunks usados por outras abas ou formulários ainda na versão anterior.
    await self.clients.claim();
  })());
});
// Não assume que um formulário legado aguenta controllerchange sem bloquear a tela.
async function hasLegacyPrivateClient() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const privateClients = clients.filter(client => {
    if (!client.url) return false;
    const path = new URL(client.url).pathname.toLowerCase();
    return path === '/admin' || path.startsWith('/admin/') || path === '/conta' || path.startsWith('/conta/') || path === '/mensagens' || path.startsWith('/mensagens/')
      || ['/entrar','/criar-conta','/recuperar-senha','/redefinir-senha','/auth/retorno'].includes(path);
  });
  const capabilities = await Promise.all(privateClients.map(client => new Promise(resolve => {
    const channel = new MessageChannel();
    let finished = false;
    const done = value => { if (finished) return; finished = true; clearTimeout(timer); channel.port1.close(); channel.port2.close(); resolve(value); };
    const timer = setTimeout(() => done(false), 400);
    channel.port1.onmessage = event => done(event.data?.protocol === 1);
    try { client.postMessage({ type: 'PEREIRAO_CAN_ACCEPT_CONTROLLER' }, [channel.port2]); } catch { done(false); }
  })));
  return capabilities.some(value => !value);
}
function publicClient(source) {
  if (typeof source?.navigate !== 'function') return false;
  const target = new URL(source.url);
  return target.origin === self.location.origin && (target.pathname === '/' || target.pathname === '/buscar'
    || target.pathname.startsWith('/prestadores/') || target.pathname.startsWith('/trabalhos/'));
}
self.addEventListener('message', event => {
  if(event.data?.type==='PEREIRAO_PUSH_PROTOCOL'&&event.ports?.[0])event.ports[0].postMessage({pushProtocol:self.navigator?.locks?.request&&typeof indexedDB!=='undefined'?2:0});
  if (event.data?.type === 'PEREIRAO_GET_VERSION' && event.ports?.[0]) {
    event.ports[0].postMessage({ version: VERSION });
  }
  if (event.data?.type === 'PEREIRAO_ACTIVATE_UPDATE') {
    // PR19–21 guardavam uma referência ao waiting mesmo após outra aba ativá-lo.
    // O clique explícito então chegava ao worker JÁ ativo e skipWaiting não fazia nada.
    const alreadyActive = self.registration?.active?.state === 'activated'
      && !self.registration.waiting && !self.registration.installing;
    event.waitUntil((async () => {
      const source = event.source;
      if (!alreadyActive && await hasLegacyPrivateClient()) {
        // Sem ativação global: mantém a tela e os dados dos formulários legados.
        source?.postMessage?.({ type: 'PEREIRAO_UPDATE_DEFERRED' });
        // Um worker waiting não controla a página: WindowClient.navigate rejeitaria.
        // Não força ativação nem recarga. Clientes legados exigem recarga normal inicial.
        return;
      }
      await self.skipWaiting();
      if (!alreadyActive || event.data.protocol === 1 || typeof source?.navigate !== 'function') return;
      // Somente a aba pública que pediu atualização. Nunca navega outras abas ou formulários privados.
      if (publicClient(source)) await source.navigate(source.url);
    })());
  }
  if (event.data?.type === 'PEREIRAO_CLIENT_VERSION' && event.source?.id && /^[a-f0-9]{20}$/.test(event.data.version)) {
    clientVersions.set(event.source.id, event.data.version);
    event.waitUntil((async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // Abas antigas/sem resposta impedem a coleta. Nenhum dado de sessão é armazenado.
      if (!clients.length || clients.some(client => clientVersions.get(client.id) !== VERSION)) return;
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    })());
  }
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  // POST, Auth, API, Supabase/Storage, URLs assinadas e recursos não listados nunca usam CacheStorage.
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Authorization') || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })).catch(async () =>
      (await (await caches.open(CACHE_NAME)).match(OFFLINE)) ||
      new Response('Sem conexão. Conecte-se à internet para continuar.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
    ));
    return;
  }
  if (!url.search && ALLOWED.has(url.pathname)) event.respondWith(staticResponse(request, url.pathname));
  else if (!url.search && /^\/assets\/[a-zA-Z0-9_-]+\.(?:js|css|woff2)$/.test(url.pathname)) {
    // Uma aba antiga continua usando SOMENTE suas URLs com hash, nunca um chunk de outro nome.
    event.respondWith((async () => {
      for (const key of await caches.keys()) {
        if (!key.startsWith(CACHE_PREFIX)) continue;
        const stored = await (await caches.open(key)).match(url.pathname);
        if (stored && validStatic(stored, url.pathname)) return stored;
      }
      return fetch(request); // Nunca salva um recurso desconhecido ou resposta dinâmica.
    })());
  }
});
// Shared with src/push/device.ts. Missing/corrupt storage fails closed, including closed-app Push.
async function pushDevice(){
 try{return await new Promise((resolve,reject)=>{
  const open=indexedDB.open('pereirao-push-device-v1',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('device');
  open.onerror=()=>reject(Error('Unavailable'));
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('device','readonly'),get=tx.objectStore('device').get('current');let state=null;get.onsuccess=()=>{state=get.result??null;};tx.oncomplete=()=>{db.close();resolve(state);};tx.onerror=()=>{db.close();reject(Error('Unavailable'));};};
 });}catch{return null;}
}
async function authorizedPush(payload){
 const state=await pushDevice();
 return !!(state?.status==='active'&&typeof payload.bindingId==='string'&&payload.bindingId===state.bindingId&&payload.recipientId===state.userId);
}
const messagePath = value => typeof value === 'string' && /^\/mensagens\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : '/mensagens';
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data?.json?.() || {}; } catch { payload = { body: event.data?.text?.() || '' }; }
  const sender = typeof payload.sender === 'string' ? payload.sender.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 80) : '';
  const title = sender ? 'PEREIRÃO · ' + sender : 'PEREIRÃO';
  const options = {
    body: ['Enviou uma foto.', 'Enviou fotos.', 'Enviou uma mensagem de voz.'].includes(payload.body)
      ? payload.body : 'Você recebeu uma nova mensagem. Abra o PEREIRÃO para ler.',
    icon: '/images/pwa/pereirao-v2-192.png',
    badge: '/images/pwa/pereirao-v2-192.png',
    tag: typeof payload.tag === 'string' ? payload.tag : 'pereirao-message',
    data: { url: messagePath(payload.url),recipientId:payload.recipientId,bindingId:payload.bindingId },
  };
  event.waitUntil((async()=>{
    // Same origin lock as logout: no in-flight display can race past logout cleanup.
    if(!self.navigator?.locks?.request)return;
    await self.navigator.locks.request('pereirao-push-device',async()=>{if(await authorizedPush(payload))await self.registration.showNotification(title,options);});
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(messagePath(event.notification.data?.url), self.location.origin).href;
  event.waitUntil((async () => {
    if(!self.navigator?.locks?.request)return;
    return self.navigator.locks.request('pereirao-push-device',async()=>{
      if(!await authorizedPush(event.notification.data??{}))return;
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const sameConversation = windows.find(client => client.url === target);
      if (sameConversation) return sameConversation.focus();
      const existing = windows.find(publicClient);
      if (existing) { await existing.navigate(target); return existing.focus(); }
      return self.clients.openWindow(target);
    });
  })());
});
