import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {expect,it,vi} from 'vitest';
import {App} from '../app/App';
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
 expect(screen.queryByRole('link', {name:'Abrir gestão'})).not.toBeInTheDocument();
 const navigation = screen.getByRole('navigation', {name:'Navegação principal'});
 const management = navigation.querySelector<HTMLAnchorElement>('a[href="/conta/gestao"]')!;
 fireEvent.click(management);
 expect(await screen.findByRole('combobox', {name:'Meu negócio'})).toHaveValue(business.id);
 expect(management).toHaveAttribute('aria-current', 'page');
 expect(screen.queryByRole('link',{name:'Painel administrativo'})).not.toBeInTheDocument();
});

it('reports a temporary eligibility failure and retries rather than silently hiding CRM',async()=>{
 const repo=crmFixture({empty:true}).repo;
 repo.businesses=vi.fn().mockRejectedValueOnce(new Error('network unavailable')).mockResolvedValue([{id:'retry-business',name:'Negócio autorizado',type:'autonomo',role:'owner'}]);
 renderManagement(repo);
 expect(await screen.findByRole('alert')).toHaveTextContent(/Confira sua conexão/i);
 expect(screen.queryByRole('link',{name:'Criar perfil profissional'})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
 expect(await screen.findByRole('combobox',{name:'Meu negócio'})).toHaveValue('retry-business');
 expect(repo.businesses).toHaveBeenCalledTimes(2);
});
it('identifies loading separately from having no manageable business',async()=>{
 let finish!:(value:CrmBusiness[])=>void;
 const repo={businesses:vi.fn(()=>new Promise<CrmBusiness[]>(resolve=>{finish=resolve;})),query:vi.fn(),command:vi.fn()} as CrmRepository;
 renderManagement(repo);
 await waitFor(() => expect(finish).toBeDefined());
 expect(screen.getByRole('status')).toBeVisible();
 expect(screen.queryByRole('link',{name:'Criar perfil profissional'})).not.toBeInTheDocument();
 finish([]);
 expect(await screen.findByRole('link',{name:'Criar perfil profissional'})).toHaveAttribute('href','/conta/profissional/cadastro');
 expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

function renderManagement(repo: CrmRepository, authenticated = true) {
 const work = createWorkFixtures(false, !authenticated);
 render(<MemoryRouter initialEntries={['/conta/gestao']}>
  <App authGateway={work.gateway} crmRepository={repo} messageRepository={null} />
 </MemoryRouter>);
}

it('keeps the CRM behind sign-in and preserves the intended route for visitors', async () => {
 const repo = crmFixture().repo;
 const businesses = vi.spyOn(repo, 'businesses');
 renderManagement(repo, false);
 await screen.findByRole('heading', {name:'Entrar'});
 expect(screen.getByRole('link', {name:'Criar conta'})).toHaveAttribute('href','/criar-conta?next=%2Fconta%2Fgestao');
 expect(businesses).not.toHaveBeenCalled();
});
