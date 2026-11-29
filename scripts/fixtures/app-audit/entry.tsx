// QA local identificada; nunca importa dados operacionais ou grava no Supabase.
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {App} from '../../../src/app/App';
import {emptyHours} from '../../../src/hours/model';
import type {HoursRepository,WorkingHours} from '../../../src/hours/model';
import {marketplaceFixture} from '../../../src/test/marketplaceFixtures';
import {categoryCatalog16} from '../../../src/test/categoryCatalog';
import {createWorkFixtures} from '../../../src/test/workFixtures';
import {adminFixture} from '../../../src/test/adminFixtures';
import '../../../src/styles/main.scss';
const params=new URLSearchParams(location.search),market=marketplaceFixture(),work=createWorkFixtures();
market.getCategories=async()=>categoryCatalog16;
const initial={...emptyHours(),enabled:true};
initial.schedule[1]=[{start:'08:00',end:'12:00'},{start:'13:00',end:'18:00'}];
initial.schedule[2]=[{start:'22:00',end:'06:00'}];
initial.schedule[4]=[{start:'00:00',end:'00:00'}];
const key='pereirao-hours-local-qa';
let saved:WorkingHours=JSON.parse(localStorage.getItem(key)??JSON.stringify(initial));
const hours:HoursRepository={available:async()=>true,get:async()=>({available:true,data:structuredClone(saved)}),save:async(_id,value)=>{saved={...structuredClone(value),updatedAt:new Date().toISOString()};localStorage.setItem(key,JSON.stringify(saved));}};

if(params.get('empty')==='1')market.search=async(_filters,page)=>({items:[],page,hasNext:false});
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={[params.get('path')??'/']}><p style={{fontSize:12,textAlign:'center',background:'#e5f7fc'}}>Revisão local · dados sintéticos · sem operações remotas</p><App hoursRepository={params.get('hours')==='1'?hours:null} authGateway={work.gateway} professionalRepository={work.professional} workRepository={work.work} marketplaceRepository={market} adminRepository={adminFixture().repo}/></MemoryRouter>);
