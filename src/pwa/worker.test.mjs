import {IDBFactory} from 'fake-indexeddb';
// @vitest-environment node
import { readFile, mkdtemp, mkdir, writeFile, cp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, it, expect, vi } from "vitest";
import { buildPwa } from "../../scripts/build-pwa.mjs";
const template = await readFile(
  new URL("./service-worker.js", import.meta.url),
  "utf8",
);
const paths = [
  "/assets/app-123.js",
  "/assets/app-123.css",
  "/offline.html",
  "/images/pwa/pereirao-v2-192.png",
];
function mime(path) {
  return path.endsWith(".html")
    ? "text/html"
    : path.endsWith(".css")
      ? "text/css"
      : path.endsWith(".png")
        ? "image/png"
        : "text/javascript";
}
function worker(initialDevice={status:'active',userId:'recipient',bindingId:'binding'}) {
  const indexedDB=new IDBFactory();
  async function setDevice(state){return new Promise((resolve,reject)=>{const open=indexedDB.open('pereirao-push-device-v1',1);open.onupgradeneeded=()=>open.result.createObjectStore('device');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('device','readwrite');if(state)tx.objectStore('device').put(state,'current');else tx.objectStore('device').delete('current');tx.oncomplete=()=>{db.close();resolve();};};});}
  const seed=setDevice(initialDevice);
  const stores = new Map(),
    listeners = new Map();
  const caches = {
    open: vi.fn(async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const map = stores.get(name);
      return {
        match: async (path) => map.get(path)?.clone(),
        put: async (path, response) => map.set(path, response.clone()),
      };
    }),
    keys: async () => [...stores.keys()],
    delete: vi.fn(async (name) => stores.delete(name)),
  };
  const request = vi.fn(
    async (input) =>
      new Response(
        "Static " +
          new URL(typeof input === "string" ? input : input.url).pathname,
        {
          headers: {
            "Content-Type": mime(
              new URL(typeof input === "string" ? input : input.url).pathname,
            ),
          },
        },
      ),
  );
  const self = {
    navigator:{locks:{request:async(_name,action)=>action()}},
    location: { origin: "https://pereirao.example" },
    clients: { claim: vi.fn(async () => {}), matchAll: vi.fn(async () => [{id:"tab-a"},{id:"tab-b"}]) },
    skipWaiting: vi.fn(async () => {}),
    addEventListener: (name, fn) => listeners.set(name, fn),
  };
  runInNewContext(
    template
      .replace("__PWA_VERSION__", "aaaaaaaaaaaaaaaaaaaa")
      .replace("__STATIC_ASSETS__", JSON.stringify(paths)),
    { indexedDB, self, caches, Request, Response, URL, Set, MessageChannel, setTimeout, clearTimeout, fetch: request },
  );
  async function dispatch(name, event = {}) {
    await seed;
    const jobs = [];
    let response;
    listeners.get(name)({
      ...event,
      waitUntil: (p) => jobs.push(p),
      respondWith: (p) => {
        response = p;
      },
    });
    await Promise.all(jobs);
    return response ? await response : undefined;
  }
  return { stores, caches, self, request, dispatch, setDevice };
}
function request(path, options = {}, navigation = false) {
  const r = new Request(new URL(path, "https://pereirao.example"), options);
  if (navigation) Object.defineProperty(r, "mode", { value: "navigate" });
  return r;
}
describe("worker: cache explícito e privado por versão", () => {
  it("pré-carrega apenas suporte offline sem disputar rede com rotas lazy", async () => {
    const f = worker();
    await f.dispatch("install");
    expect([...f.stores.get("pereirao-static-aaaaaaaaaaaaaaaaaaaa").keys()]).toEqual(paths.filter(path => !path.startsWith("/assets/")));
    expect(f.self.skipWaiting).not.toHaveBeenCalled();
    expect(
      f.request.mock.calls.every(
        ([r]) => r.cache === "reload" && r.redirect === "error",
      ),
    ).toBe(true);
  });
  it("mantém o cache ativo anterior quando uma instalação nova falha", async () => {
    const f = worker();
    f.stores.set("pereirao-static-old", new Map());
    f.request.mockRejectedValueOnce(Error("offline"));
    await expect(f.dispatch("install")).rejects.toThrow("offline");
    expect(f.stores.has("pereirao-static-old")).toBe(true);
    expect(f.stores.has("pereirao-static-aaaaaaaaaaaaaaaaaaaa")).toBe(false);
  });
  it("recusa HTML no lugar de um asset e limpa instalação incompleta", async () => {
    const f = worker();
    f.request.mockResolvedValueOnce(
      new Response("<html>offline</html>", { headers: { "Content-Type": "text/html" } }),
    ).mockResolvedValueOnce(
      new Response("<html>login</html>", {
        headers: { "Content-Type": "text/html" },
      }),
    );
    await expect(f.dispatch("install")).rejects.toThrow();
    expect(f.stores.has("pereirao-static-aaaaaaaaaaaaaaaaaaaa")).toBe(false);
  });
  it("preserva versões usadas por outras abas na ativação", async () => {
    const f = worker();
    f.stores.set("another-app-cache", new Map());
    f.stores.set("pereirao-static-old", new Map());
    await f.dispatch("activate");
    expect(f.stores.has("another-app-cache")).toBe(true);
    expect(f.stores.has("pereirao-static-old")).toBe(true);
    expect(f.self.clients.claim).toHaveBeenCalledOnce();
  });
  it("só coleta caches antigos após TODAS as abas confirmarem a versão nova",async()=>{
    const f=worker(); f.stores.set('pereirao-static-old',new Map()); f.stores.set('another-app-cache',new Map());
    await f.dispatch('message',{source:{id:'tab-a'},data:{type:'PEREIRAO_CLIENT_VERSION',version:'aaaaaaaaaaaaaaaaaaaa'}});
    expect(f.stores.has('pereirao-static-old')).toBe(true);
    await f.dispatch('message',{source:{id:'tab-b'},data:{type:'PEREIRAO_CLIENT_VERSION',version:'bbbbbbbbbbbbbbbbbbbb'}});
    expect(f.stores.has('pereirao-static-old')).toBe(true);
    await f.dispatch('message',{source:{id:'tab-b'},data:{type:'PEREIRAO_CLIENT_VERSION',version:'aaaaaaaaaaaaaaaaaaaa'}});
    expect(f.stores.has('pereirao-static-old')).toBe(false);
    expect(f.stores.has('another-app-cache')).toBe(true);
  });
  it('serve o mesmo hash antigo para uma aba preservada, sem trocar por chunk novo',async()=>{
    const f=worker(); f.stores.set('pereirao-static-old',new Map([['/assets/old-123.js',new Response('old chunk',{headers:{'Content-Type':'text/javascript'}})]]));
    const response=await f.dispatch('fetch',{request:request('/assets/old-123.js')});
    expect(await response.text()).toBe('old chunk'); expect(f.request).not.toHaveBeenCalled();
  });
  it('version.json e manifesto nunca entram no CacheStorage',async()=>{
    const f=worker(); for(const path of ['/version.json','/manifest.webmanifest']) expect(await f.dispatch('fetch',{request:request(path)})).toBeUndefined();
    expect(f.caches.open).not.toHaveBeenCalled();
  });
  it("só aplica atualização mediante a mensagem esperada", async () => {
    const f = worker();
    await f.dispatch("message", { data: { type: "UNKNOWN" } });
    expect(f.self.skipWaiting).not.toHaveBeenCalled();
    await f.dispatch("message", { data: { type: "PEREIRAO_ACTIVATE_UPDATE" } });
    expect(f.self.skipWaiting).toHaveBeenCalledOnce();
  });
  it.each([
    "/api/admin",
    "/api/sandbox-billing",
    "/api/asaas-webhook",
    "/api/asaas-production-webhook",
    "/api/production-billing-recovery",
    "/api/other",
    "https://yazdjiwaksamizrbqewq.supabase.co/rest/v1/profiles",
    "https://yazdjiwaksamizrbqewq.supabase.co/auth/v1/user",
    "https://yazdjiwaksamizrbqewq.supabase.co/storage/v1/object/sign/business-portfolio/private.webp?token=private",
    "/foto.webp?token=private",
    "/assets/app-123.js?token=private",
    "/images/providers/private.png",
  ])("não intercepta nem armazena %s", async (path) => {
    const f = worker();
    expect(
      await f.dispatch("fetch", { request: request(path) }),
    ).toBeUndefined();
    expect(f.caches.open).not.toHaveBeenCalled();
    expect(f.request).not.toHaveBeenCalled();
  });
  it("não intercepta POST nem estático com Authorization", async () => {
    const f = worker();
    for (const r of [
      request("/api/admin", { method: "POST", body: "private" }),
      request("/assets/app-123.js", {
        headers: { Authorization: "Bearer private" },
      }),
    ])
      expect(await f.dispatch("fetch", { request: r })).toBeUndefined();
    expect(f.caches.open).not.toHaveBeenCalled();
  });
  it.each([
    "/admin",
    "/conta",
    "/entrar",
    "/prestadores/profissional",
    "/trabalhos/00000000-0000-4000-8000-000000000001",
    "/auth/retorno?code=private",
  ])("busca HTML atual sem cache para %s", async (path) => {
    const f = worker();
    const response = await f.dispatch("fetch", {
      request: request(path, {}, true),
    });
    expect(response.status).toBe(200);
    expect(f.request.mock.calls[0][0].cache).toBe("no-store");
    expect(f.caches.open).not.toHaveBeenCalled();
  });
  it("retorna offline genérico em navegação sem gravar a URL privada", async () => {
    const f = worker();
    await f.dispatch("install");
    f.request.mockRejectedValue(Error("offline"));
    const response = await f.dispatch("fetch", {
      request: request("/admin?session=private", {}, true),
    });
    expect(await response.text()).toContain("/offline.html");
    expect([...f.stores.get("pereirao-static-aaaaaaaaaaaaaaaaaaaa").keys()]).toEqual(paths.filter(path => !path.startsWith("/assets/")));
    expect(
      JSON.stringify([...f.stores.get("pereirao-static-aaaaaaaaaaaaaaaaaaaa").keys()]),
    ).not.toContain("private");
  });
  it("retorna 503 seguro se o fallback estiver ausente", async () => {
    const f = worker();
    f.request.mockRejectedValue(Error("offline"));
    const response = await f.dispatch("fetch", {
      request: request("/conta", {}, true),
    });
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
  it("armazena chunk sob demanda e o serve offline sem pré-carregar todas as rotas", async () => {
    const f = worker();
    await f.dispatch("install");
    expect(f.request.mock.calls.some(([r]) => new URL(r.url).pathname.startsWith("/assets/"))).toBe(false);
    await f.dispatch("fetch", { request: request("/assets/app-123.js") });
    f.request.mockRejectedValue(Error("offline"));
    const r = await f.dispatch("fetch", {
      request: request("/assets/app-123.js"),
    });
    expect(await r.text()).toContain("Static /assets/app-123.js");
  });
});
describe("manifesto e build do PWA", () => {
  it("usa a Home, standalone, identidade e ícones PNG válidos", async () => {
    const manifest = JSON.parse(
      await readFile("public/manifest.webmanifest", "utf8"),
    );
    expect(manifest).toMatchObject({
      id: "/",
      name: "PEREIRÃO",
      start_url: "/?source=pwa",
      scope: "/",
      display: "standalone",
      theme_color: "#061A3C",
      background_color: "#FFFFFF",
    });
    for (const icon of manifest.icons) {
      const png = await readFile("public" + icon.src);
      expect(png.toString("hex", 0, 8)).toBe("89504e470d0a1a0a");
      expect(icon.sizes).toBe(
        png.readUInt32BE(16) + "x" + png.readUInt32BE(20),
      );
    }
    const apple = await readFile("public/images/pwa/pereirao-v2-apple-180.png");
    expect(apple.readUInt32BE(16)).toBe(180);
    expect(apple.readUInt32BE(20)).toBe(180);
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);
  });
  it("instala a Administração com identidade própria e abertura dentro do painel", async () => {
    const manifest = JSON.parse(await readFile("public/admin.webmanifest", "utf8"));
    expect(manifest).toMatchObject({ id: "/admin/", start_url: "/admin/painel", scope: "/admin/", display: "standalone", name: "Pereirão Admin" });
    const config = JSON.parse(await readFile("vercel.json", "utf8"));
    expect(config.rewrites).toContainEqual({ source: "/admin/:path*", destination: "/admin-shell.html" });
  });
  it("gera versão determinística e a altera quando qualquer recurso muda", async () => {
    const directory = await mkdtemp(join(tmpdir(), "pereirao-pwa-"));
    try {
      await cp("public", directory, { recursive: true });
      await mkdir(join(directory, "assets"));
      await writeFile(join(directory,"index.html"),await readFile("index.html", "utf8"));
      await writeFile(
        join(directory, "assets", "app-123.js"),
        'console.log("public")',
      );
      await writeFile(join(directory, "assets", "private.map"), "not cached");
      const first = await buildPwa(directory),
        same = await buildPwa(directory);
      const adminShell = await readFile(join(directory, "admin-shell.html"), "utf8");
      expect(adminShell).not.toContain('href="/admin.webmanifest"');
      expect(adminShell).not.toContain('href="/manifest.webmanifest"');
      expect(adminShell).toContain('<title>Pereirão Admin</title>');
      expect(same.version).toBe(first.version);
      expect(JSON.parse(await readFile(join(directory,'version.json'),'utf8'))).toEqual({version:first.version});
      expect(await readFile(join(directory,'index.html'),'utf8')).toContain(`name="pereirao-build" content="${first.version}"`);
      await writeFile(join(directory,'index.html'),'<html><head></head><body>changed HTML</body></html>');
      expect((await buildPwa(directory)).version).not.toBe(first.version);
      await writeFile(
        join(directory, "assets", "app-123.js"),
        'console.log("updated")',
      );
      expect((await buildPwa(directory)).version).not.toBe(first.version);
      const source = await readFile(join(directory, "sw.js"), "utf8");
      expect(source).not.toContain("__PWA_VERSION__");
      expect(source).not.toContain("private.map");
      expect(source).not.toContain("/api/admin");
      expect(source).not.toContain("index.html");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  it("preserva o diagnóstico de servidor e impede cache HTTP do worker", async () => {
    const config = JSON.parse(await readFile("vercel.json", "utf8"));
    expect(config.buildCommand).toBe(
      "npm run build && node scripts/check-asaas-sandbox.mjs",
    );
    expect(config.rewrites[0]).toEqual({
      source: "/api/admin",
      destination: "/api/admin",
    });
    expect(
      config.headers.find((h) => h.source === "/sw.js").headers,
    ).toContainEqual({ key: "Cache-Control", value: "no-store" });
    const index = await readFile("index.html", "utf8");
    expect(index).toContain("viewport-fit=cover");
    expect(index).toContain("/manifest.webmanifest");
    expect(index).toContain("apple-touch-icon");
  });
});
describe('contrato HTTP de versões',()=>{
 it('impede HTML/version/SW obsoletos e mantém hashes imutáveis sem alterar rotas de API',async()=>{
  const config=JSON.parse(await readFile('vercel.json','utf8'));
  const policy=source=>config.headers.filter(h=>h.source===source).flatMap(h=>h.headers);
  expect(policy('/(.*)')).toContainEqual({key:'Cache-Control',value:'no-store'});
  expect(policy('/version.json')).toContainEqual({key:'Cache-Control',value:'no-store'});
  expect(policy('/assets/(.*)')).toContainEqual({key:'Cache-Control',value:'public, max-age=31536000, immutable'});
  expect(policy('/manifest.webmanifest')).toContainEqual({key:'Cache-Control',value:'no-cache'});
  for(const path of ['/api/admin','/api/sandbox-billing','/api/asaas-webhook']) expect(config.rewrites).toContainEqual({source:path,destination:path});
 });
});
describe('protocolo público de identificação do worker',()=>{
 it('responde somente com o hash do build e não ativa/limpa caches por consulta',async()=>{
  const f=worker(),port={postMessage:vi.fn()};
  await f.dispatch('message',{data:{type:'PEREIRAO_GET_VERSION'},ports:[port]});
  expect(port.postMessage).toHaveBeenCalledWith({version:'aaaaaaaaaaaaaaaaaaaa'});
  expect(f.self.skipWaiting).not.toHaveBeenCalled();expect(f.caches.open).not.toHaveBeenCalled();expect(f.caches.delete).not.toHaveBeenCalled();
 });
});
describe('ponte de clique explícito das versões PR19–21',()=>{
 it('recarrega somente a aba pública que pediu atualização ao worker já ativo',async()=>{
  const f=worker();f.self.registration={active:{state:'activated'},waiting:null,installing:null};const source={url:'https://pereirao.example/buscar?cidade=guaira-pr#resultado',navigate:vi.fn(async()=>{})};
  await f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE'},source});
  expect(source.navigate).toHaveBeenCalledWith(source.url);expect(f.caches.delete).not.toHaveBeenCalled();
 });
 it.each(['/conta','/conta/profissional/cadastro','/admin','/auth/retorno?code=private'])('não força formulário/rota privada %s',async path=>{
  const f=worker();f.self.registration={active:{state:'activated'},waiting:null,installing:null};const source={url:'https://pereirao.example'+path,navigate:vi.fn()};
  await f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE'},source});expect(source.navigate).not.toHaveBeenCalled();
 });
 it('não interfere na confirmação e controle de reload dos controladores novos',async()=>{
  const f=worker();f.self.registration={active:{state:'activated'},waiting:null,installing:null};const source={url:'https://pereirao.example/',navigate:vi.fn()};
  await f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE',protocol:1},source});expect(source.navigate).not.toHaveBeenCalled();
 });
 it('worker que ainda está waiting só ativa, sem navegar duas vezes',async()=>{
  const f=worker();f.self.registration={active:{state:'activated'},waiting:{state:'installed'},installing:null};const source={url:'https://pereirao.example/',navigate:vi.fn()};
  await f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE'},source});expect(source.navigate).not.toHaveBeenCalled();expect(f.self.skipWaiting).toHaveBeenCalledOnce();
 });
});
describe('proteção de formulários privados legados na ativação',()=>{
 it('adia ativação global enquanto uma aba privada antiga não responde ao protocolo',async()=>{
  const f=worker(),source={url:'https://pereirao.example/',navigate:vi.fn(),postMessage:vi.fn()};
  f.self.clients.matchAll.mockResolvedValue([{id:'old-form',url:'https://pereirao.example/conta/profissional/cadastro',postMessage:vi.fn()}]);
  await f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE',protocol:1},source});
  expect(f.self.skipWaiting).not.toHaveBeenCalled();expect(source.navigate).not.toHaveBeenCalled();expect(source.postMessage).toHaveBeenCalledWith({type:'PEREIRAO_UPDATE_DEFERRED'});
 });
 it('não tenta navegar a partir do waiting sem controlar a página legada',async()=>{
  const f=worker(),source={url:'https://pereirao.example/buscar?cidade=guaira-pr',navigate:vi.fn(async()=>{throw new TypeError('The service worker does not control this client');}),postMessage:vi.fn()};
  f.self.registration={active:{state:'activated'},waiting:{state:'installed'},installing:null};
  f.self.clients.matchAll.mockResolvedValue([{id:'old-form',url:'https://pereirao.example/conta',postMessage:vi.fn()}]);
  await expect(f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE'},source})).resolves.toBeUndefined();
  expect(f.self.skipWaiting).not.toHaveBeenCalled();expect(source.navigate).not.toHaveBeenCalled();expect(source.postMessage).toHaveBeenCalledWith({type:'PEREIRAO_UPDATE_DEFERRED'});
 });
 it('permite ativação com formulário no controlador novo que preserva edições',async()=>{
  const f=worker();f.self.clients.matchAll.mockResolvedValue([{id:'new-form',url:'https://pereirao.example/conta',postMessage:(_data,ports)=>ports[0].postMessage({protocol:1})}]);
  await f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE',protocol:1}});expect(f.self.skipWaiting).toHaveBeenCalledOnce();
 });
});
it('adia ativação também com rota privada legada em maiúsculas',async()=>{
 const f=worker(),source={postMessage:vi.fn()};
 f.self.clients.matchAll.mockResolvedValue([{id:'legacy-admin',url:'https://pereirao.example/ADMIN',postMessage:vi.fn()}]);
 await f.dispatch('message',{data:{type:'PEREIRAO_ACTIVATE_UPDATE',protocol:1},source});
 expect(f.self.skipWaiting).not.toHaveBeenCalled();expect(source.postMessage).toHaveBeenCalledWith({type:'PEREIRAO_UPDATE_DEFERRED'});
});

describe('Push privacy and safe conversation navigation',()=>{
 const id='00000000-0000-4000-8000-000000000123',path='/mensagens/'+id;
 it('shows a generic notification exactly once, hiding legacy private payloads',async()=>{const f=worker();f.self.registration={showNotification:vi.fn(async()=>{})};await f.dispatch('push',{data:{json:()=>({recipientId:'recipient',bindingId:'binding',title:'Nome privado',body:'Texto privado',url:path})}});expect(f.self.registration.showNotification).toHaveBeenCalledOnce();const [title,options]=f.self.registration.showNotification.mock.calls[0];expect(title).toBe('PEREIRÃO');expect(options.body).not.toContain('Texto privado');expect(options.data.url).toBe(path);});
 it('opens a new window without replacing a private form',async()=>{const f=worker(),tab={url:'https://pereirao.example/conta/profissional/editar',navigate:vi.fn(),focus:vi.fn()};f.self.clients.matchAll.mockResolvedValue([tab]);f.self.clients.openWindow=vi.fn(async()=>{});await f.dispatch('notificationclick',{notification:{close:vi.fn(),data:{url:path,recipientId:'recipient',bindingId:'binding'}}});expect(tab.navigate).not.toHaveBeenCalled();expect(f.self.clients.openWindow).toHaveBeenCalledWith('https://pereirao.example'+path);});
 it('focuses the same conversation without discarding a reply',async()=>{const f=worker(),tab={url:'https://pereirao.example'+path,navigate:vi.fn(),focus:vi.fn(async()=>{})};f.self.clients.matchAll.mockResolvedValue([tab]);await f.dispatch('notificationclick',{notification:{close:vi.fn(),data:{url:path,recipientId:'recipient',bindingId:'binding'}}});expect(tab.focus).toHaveBeenCalledOnce();expect(tab.navigate).not.toHaveBeenCalled();});
 it('rejects off-origin paths even when provided directly to notificationclick',async()=>{const f=worker();f.self.clients.matchAll.mockResolvedValue([]);f.self.clients.openWindow=vi.fn(async()=>{});await f.dispatch('notificationclick',{notification:{close:vi.fn(),data:{url:'https://evil.invalid',recipientId:'recipient',bindingId:'binding'}}});expect(f.self.clients.openWindow).toHaveBeenCalledWith('https://pereirao.example/mensagens');});
});

describe('persistent Push logout containment',()=>{
 const payload={recipientId:'recipient',bindingId:'binding',url:'/mensagens/00000000-0000-4000-8000-000000000123'};
 it.each([null,{status:'blocked',userId:'recipient',bindingId:'binding'},{status:'active',userId:'other',bindingId:'other-binding'}])('never shows stale Push after logout/account change: %j',async state=>{const f=worker(state);f.self.registration={showNotification:vi.fn()};await f.dispatch('push',{data:{json:()=>payload}});expect(f.self.registration.showNotification).not.toHaveBeenCalled();});
 it('blocks legacy payload without a binding, even with active identity',async()=>{const f=worker();f.self.registration={showNotification:vi.fn()};await f.dispatch('push',{data:{json:()=>({url:payload.url})}});expect(f.self.registration.showNotification).not.toHaveBeenCalled();});
 it('rechecks binding on click after logout, without opening the old conversation',async()=>{const f=worker();f.self.clients.openWindow=vi.fn();await f.setDevice({status:'blocked',userId:'recipient',bindingId:'binding'});await f.dispatch('notificationclick',{notification:{close:vi.fn(),data:payload}});expect(f.self.clients.openWindow).not.toHaveBeenCalled();});
 it('rejects an old in-flight binding after reactivation of the same account',async()=>{const f=worker({status:'active',userId:'recipient',bindingId:'new-binding'});f.self.registration={showNotification:vi.fn()};await f.dispatch('push',{data:{json:()=>payload}});expect(f.self.registration.showNotification).not.toHaveBeenCalled();});
});
it('advertises Push isolation protocol without exposing identity or activating a waiting worker',async()=>{const f=worker(),port={postMessage:vi.fn()};await f.dispatch('message',{data:{type:'PEREIRAO_PUSH_PROTOCOL'},ports:[port]});expect(port.postMessage).toHaveBeenCalledWith({pushProtocol:2});expect(f.self.skipWaiting).not.toHaveBeenCalled();});
it('does not advertise safe Push when worker Web Locks are unavailable',async()=>{const f=worker(),port={postMessage:vi.fn()};f.self.navigator={};await f.dispatch('message',{data:{type:'PEREIRAO_PUSH_PROTOCOL'},ports:[port]});expect(port.postMessage).toHaveBeenCalledWith({pushProtocol:0});});
