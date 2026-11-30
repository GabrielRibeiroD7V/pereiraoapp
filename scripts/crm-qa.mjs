// Real Chromium rendering of synthetic CRM, no physical-device claim or remote access.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'vite';
const output=resolve(process.env.QA_OUTPUT??'docs/screenshots/minha-gestao-phase1'),temporary=await mkdtemp(join(tmpdir(),'pereirao-crm-qa-')),origin='http://127.0.0.1:5208';
let server,chrome,ws,sequence=0;const pending=new Map(),errors=[],blocked=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timed out'));},20000);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;}
async function waitFor(expression){for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(75);}throw Error('UI not ready: '+expression);}
const bid='00000000-0000-4000-8000-000000000001',eid='00000000-0000-4000-8000-00000000f201';
const cases=process.env.AGENDA_QA==='1'?[['agenda-month',`/conta/gestao/${bid}/agenda`,'Visita técnica de demonstração'],['agenda-week',`/conta/gestao/${bid}/agenda`,'Visita técnica de demonstração','Semanal'],['agenda-day',`/conta/gestao/${bid}/agenda`,'Visita técnica de demonstração','Diário'],['agenda-list',`/conta/gestao/${bid}/agenda`,'Visita técnica de demonstração','Lista'],['appointment-form',`/conta/gestao/${bid}/agenda`,'Visita técnica de demonstração','Novo agendamento'],['appointment-detail',`/conta/gestao/${bid}/agenda?atendimento=00000000-0000-4000-8000-00000000a201`,'Editar ou reagendar']]:[['entry','/conta','Abrir gestão'],['overview',`/conta/gestao/${bid}`,'Vamos cuidar do seu negócio?'],['clients',`/conta/gestao/${bid}/clientes`,'Cliente de demonstração'],['services',`/conta/gestao/${bid}/servicos`,'Manutenção e revisão'],['client-form',`/conta/gestao/${bid}/clientes`,'Cliente de demonstração','Cadastrar cliente'],['estimate-form',`/conta/gestao/${bid}/servicos`,'Manutenção e revisão','Novo orçamento'],['estimate',`/conta/gestao/${bid}/servicos?orcamento=${eid}`,'Editar orçamento']];
try{
 await mkdir(output,{recursive:true});
 server=await createServer({define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'""'},server:{host:'127.0.0.1',port:5208,strictPort:true}});await server.listen();
 chrome=spawn(process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=0',`--user-data-dir=${temporary}`,'--no-first-run','--no-default-browser-check','--disable-background-networking','about:blank'],{stdio:'ignore'});
 let port;for(let i=0;i<100;i++){try{port=(await readFile(join(temporary,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(100);}}assert.ok(port,'Chrome unavailable');
 const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 ws.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.id){const item=pending.get(data.id);if(item){pending.delete(data.id);data.error?item.reject(Error(JSON.stringify(data.error))):item.resolve(data.result);}return;}if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.text);if(data.method==='Fetch.requestPaused'){const {requestId,request}=data.params,allowed=new URL(request.url).origin===origin;if(!allowed)blocked.push(new URL(request.url).origin);void call(allowed?'Fetch.continueRequest':'Fetch.failRequest',allowed?{requestId}:{requestId,errorReason:'BlockedByClient'}).catch(e=>errors.push(e.message));}});
 await call('Runtime.enable');await call('Page.enable');await call('Fetch.enable',{patterns:[{urlPattern:'http*'}]});
 const results=[];
 for(const width of [320,360,375,393,430,768,1024,1440,1920])for(const [name,path,text,action]of cases){
  const height=width<768?852:1080;await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
  await call('Page.navigate',{url:`${origin}/scripts/fixtures/crm/index.html?path=${encodeURIComponent(path)}`});await waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`);
  if(action){await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(action)}).click()`);if(name==='appointment-form'||!name.startsWith('agenda-'))await waitFor('!!document.querySelector("dialog[open]")');else await waitFor(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(action)}&&b.getAttribute('aria-pressed')==='true')`);}
  await sleep(100);
  const metrics=await evaluate(`(()=>{const d=document.querySelector('dialog[open]'),r=d?.getBoundingClientRect();return{width:innerWidth,scrollWidth:document.documentElement.scrollWidth,dialog:r?{left:r.left,right:r.right,width:r.width}:null,dialogOverflow:d?d.scrollWidth>d.clientWidth+1:false,mainNavigation:document.querySelectorAll('nav[aria-label="Navegação principal"] a').length,largeInputs:[...document.querySelectorAll('.crm-form input,.crm-form textarea,.crm-form select')].every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)}})()`);
  assert.ok(metrics.scrollWidth<=width+1,`${name} page overflow at ${width}`);assert.equal(metrics.dialogOverflow,false,`${name} dialog overflow ${width}`);assert.equal(metrics.mainNavigation,4);assert.ok(metrics.largeInputs);if(metrics.dialog)assert.ok(metrics.dialog.left>=-1&&metrics.dialog.right<=width+1);
  results.push({name,...metrics});
  if([393,1440].includes(width)&&name.startsWith('agenda-')){await evaluate(`(document.querySelector('.agenda-calendar')??document.querySelector('.agenda-filters')).scrollIntoView({block:'start'})`);await sleep(100);}
  if([393,1440].includes(width)){const shot=await call('Page.captureScreenshot',{format:'jpeg',quality:84,captureBeyondViewport:false});await writeFile(join(output,`${name}-${width}.jpg`),Buffer.from(shot.data,'base64'));}
  if(width===393&&['estimate-form','appointment-form'].includes(name)){await evaluate(`(()=>{const body=document.querySelector('.work-modal__body');body.scrollTop=body.scrollHeight;})()`);await sleep(100);const saveLabel=name==='appointment-form'?'Salvar agendamento':'Salvar orçamento';const visible=await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(saveLabel)});const r=b.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;})()`);assert.ok(visible,'Save action must be reachable inside the mobile dialog');const shot=await call('Page.captureScreenshot',{format:'jpeg',quality:84,captureBeyondViewport:false});await writeFile(join(output,`${name}-bottom-393.jpg`),Buffer.from(shot.data,'base64'));}
 }
 // A standalone display-mode rendering is an emulation, not an iPhone/PWA installation claim.
 await call('Emulation.setEmulatedMedia',{features:[{name:'display-mode',value:'standalone'},{name:'prefers-reduced-motion',value:'reduce'}]});
 await call('Page.navigate',{url:`${origin}/scripts/fixtures/crm/index.html?path=${encodeURIComponent(`/conta/gestao/${bid}/clientes`)}`});await waitFor('document.body.innerText.includes("Cliente de demonstração")');
 assert.equal(blocked.length,0);assert.equal(errors.length,0);
 await writeFile(join(output,'layout.json'),JSON.stringify({environment:'Local Chromium emulation, synthetic data only; no physical device, session or remote writes',widths:[320,360,375,393,430,768,1024,1440,1920],results,errors,blocked},null,2));
 console.log(JSON.stringify({output,cases:results.length,widths:[320,360,375,393,430,768,1024,1440,1920],errors,blocked}));
}finally{ws?.close();if(chrome&&chrome.exitCode===null){const exited=new Promise(r=>chrome.once('exit',r));chrome.kill();await Promise.race([exited,sleep(3000)]);}await server?.close();await rm(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:300});}
