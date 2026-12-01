import {financeFixture} from '../../../src/test/financeFixture';
import {agendaFixture} from '../../../src/test/agendaFixture';
// Preview-only synthetic entry. No production session, API key, contact import or remote write.
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {App} from '../../../src/app/App';
import {createWorkFixtures} from '../../../src/test/workFixtures';
import {marketplaceFixture} from '../../../src/test/marketplaceFixtures';
import {crmFixture,crmTenantA} from '../../../src/test/crmFixture';
import '../../../src/styles/main.scss';
const params=new URLSearchParams(location.search),work=createWorkFixtures(true),crm=crmFixture({storage:localStorage,empty:params.get('empty')==='1'});
const editable=work.professional.getEditable;work.professional.getEditable=async id=>{const value=await editable(id);return {...value,business:{...value.business,name:'Oficina de demonstração',type:'empresa'},input:{...value.input,name:'Oficina de demonstração',type:'empresa'}};};
const original=work.professional.listMine;work.professional.listMine=async()=>{const rows=await original();return rows.map(b=>({...b,name:'Oficina de demonstração',type:'empresa'}));};
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={[params.get('path')??`/conta/gestao/${crmTenantA}`]}><aside style={{padding:'.6rem 1rem',background:'#e5f7fc',color:'#0b1739',fontSize:12,textAlign:'center'}}>Homologação · dados sintéticos neste navegador · nenhuma operação remota <button type="button" style={{marginLeft:8}} onClick={()=>{localStorage.removeItem('pereirao.crm.preview.v1');localStorage.removeItem('pereirao.finance.preview.v1');location.reload();}}>Reiniciar demonstração</button></aside><App authGateway={work.gateway} crmRepository={crm.repo} financeRepository={financeFixture({storage:localStorage,empty:params.get('empty')==='1',clients:()=>crm.getState().clients,orders:()=>crm.getState().orders}).repo} agendaRepository={agendaFixture({clients:()=>crm.getState().clients,orders:()=>crm.getState().orders}).repo} professionalRepository={work.professional} workRepository={null} marketplaceRepository={marketplaceFixture()} messageRepository={null} hoursRepository={null} presentationRepository={null} /></MemoryRouter>);
