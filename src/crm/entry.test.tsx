import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {expect,it,vi} from 'vitest';
import {App} from '../app/App';
import {CrmEntry} from './CrmEntry';
import {CrmProvider} from './CrmProvider';
import type {CrmBusiness,CrmRepository} from './model';
import {createWorkFixtures} from '../test/workFixtures';
import {marketplaceFixture} from '../test/marketplaceFixtures';
import {crmFixture} from '../test/crmFixture';

it.each([
 ['empresa','owner'],['autonomo','owner'],['empresa','admin'],['autonomo','admin'],
] as const)('shows management for an unrelated %s account with business role %s, without platform admin or public profile dependency',async(type,role)=>{
 const business={id:crypto.randomUUID(),name:'Outro negócio legítimo',type,role} satisfies CrmBusiness;
 const repo=crmFixture({empty:true,businesses:[business]}).repo;
 const work=createWorkFixtures(true);
 work.gateway.getSession=async()=>({user:{id:crypto.randomUUID(),email:null,displayName:'Outra pessoa'}});
 work.professional.listMine=async()=>[];
 render(<MemoryRouter initialEntries={['/conta']}><App authGateway={work.gateway} professionalRepository={work.professional} crmRepository={repo} marketplaceRepository={marketplaceFixture()} messageRepository={null}/></MemoryRouter>);
 expect(await screen.findByRole('link',{name:'Abrir gestão'})).toHaveAttribute('href',`/conta/gestao/${business.id}`);
 expect(screen.queryByRole('link',{name:'Painel administrativo'})).not.toBeInTheDocument();
 expect(withMainNavigation()).toBe(4);
});
function withMainNavigation(){return screen.getByRole('navigation',{name:'Navegação principal'}).querySelectorAll('a').length;}

it('reports a temporary eligibility failure and retries rather than silently hiding CRM',async()=>{
 const repo=crmFixture({empty:true}).repo;
 repo.businesses=vi.fn().mockRejectedValueOnce(new Error('network unavailable')).mockResolvedValue([{id:'retry-business',name:'Negócio autorizado',type:'autonomo',role:'owner'}]);
 render(<MemoryRouter><CrmProvider value={repo}><CrmEntry/></CrmProvider></MemoryRouter>);
 expect(await screen.findByRole('alert')).toHaveTextContent(/gestão/i);
 expect(screen.queryByRole('link',{name:'Abrir gestão'})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
 expect(await screen.findByRole('link',{name:'Abrir gestão'})).toHaveAttribute('href','/conta/gestao/retry-business');
 expect(repo.businesses).toHaveBeenCalledTimes(2);
});
it('identifies loading separately from having no manageable business',async()=>{
 let finish!:(value:CrmBusiness[])=>void;
 const repo={businesses:vi.fn(()=>new Promise<CrmBusiness[]>(resolve=>{finish=resolve;})),query:vi.fn(),command:vi.fn()} as CrmRepository;
 render(<MemoryRouter><CrmProvider value={repo}><CrmEntry/></CrmProvider></MemoryRouter>);
 expect(screen.getByRole('status')).toHaveTextContent(/Verificando acesso/);
 finish([]);
 await waitFor(()=>expect(screen.queryByRole('status')).not.toBeInTheDocument());
 expect(screen.queryByRole('link',{name:'Abrir gestão'})).not.toBeInTheDocument();
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
