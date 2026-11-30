// Local UI fixture only: never requests a real permission, saves an endpoint or sends Push.
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {App} from '../../../src/app/App';
import {PwaController} from '../../../src/pwa/controller';
import {PwaProvider} from '../../../src/pwa/PwaProvider';
import type {MessageRepository,PushState} from '../../../src/messages/repository';
import {createWorkFixtures} from '../../../src/test/workFixtures';
import {marketplaceFixture} from '../../../src/test/marketplaceFixtures';
import {categoryCatalog16} from '../../../src/test/categoryCatalog';
import '../../../src/styles/main.scss';
const query=new URLSearchParams(location.search),mode=query.get('mode')??'installed',work=createWorkFixtures(false,query.get('visitor')==='1'),market=marketplaceFixture();
market.getCategories=async()=>categoryCatalog16;
const controller=new PwaController(window,{userAgent:mode==='iphone-browser'?'iPhone Safari':navigator.userAgent,platform:navigator.platform,maxTouchPoints:0,onLine:true,standalone:mode==='installed',serviceWorker:navigator.serviceWorker} as Navigator);
controller.start();
let enabled=localStorage.getItem('qa.push.enabled')==='true';
const selected=['available','enabled','denied','unsupported','install-required'].includes(query.get('state')??'')?query.get('state') as PushState:null;
const messages:MessageRepository={list:async()=>[],messages:async()=>({items:[],hasMore:false,customerId:'local-user'}),open:async()=>{throw Error('Disabled QA');},send:async()=>{throw Error('Disabled QA');},pushState:async()=>selected??(enabled?'enabled':'available'),enablePush:async()=>{enabled=true;localStorage.setItem('qa.push.enabled','true');return'enabled';},disablePush:async()=>{enabled=false;localStorage.removeItem('qa.push.enabled');return'available';}};
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={[query.get('path')??'/']}><PwaProvider controller={controller}><p style={{fontSize:12,textAlign:'center',background:'#e5f7fc'}}>QA local · PWA e Push simulados · nenhum envio ou gravação remota</p><App authGateway={work.gateway} professionalRepository={work.professional} marketplaceRepository={market} messageRepository={messages}/></PwaProvider></MemoryRouter>);
