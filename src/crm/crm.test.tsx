import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter,useLocation} from 'react-router-dom';
import {expect,it,vi} from 'vitest';
import {App} from '../app/App';
import {createWorkFixtures} from '../test/workFixtures';
import {marketplaceFixture} from '../test/marketplaceFixtures';
import {crmFixture,crmTenantA,crmTenantB} from '../test/crmFixture';
import type {CrmRepository,Client,CrmBusiness} from './model';
import type {AuthListener} from '../auth/types';
function setup(path=`/conta/gestao/${crmTenantA}`,repo?:CrmRepository){const f=crmFixture({empty:true}),work=createWorkFixtures(true);let emit:AuthListener=()=>{};work.gateway.subscribe=listener=>{emit=listener;return()=>{};};render(<MemoryRouter initialEntries={[path]}><App authGateway={work.gateway} professionalRepository={work.professional} crmRepository={repo??f.repo} marketplaceRepository={marketplaceFixture()} messageRepository={null}/></MemoryRouter>);return{...f,emit:(...args:Parameters<AuthListener>)=>emit(...args)};}
it('does not expose the card or operational forms before migration/authorization',async()=>{const repo={businesses:vi.fn().mockRejectedValue({code:'PGRST202'}),query:vi.fn(),command:vi.fn()} as CrmRepository;setup('/conta/gestao',repo);expect(await screen.findByRole('alert')).toHaveTextContent('preparação');expect(screen.queryByRole('button',{name:'Cadastrar cliente'})).not.toBeInTheDocument();expect(repo.query).not.toHaveBeenCalled();});
it('shows confirmed zero counts without inventing an unavailable agenda count', async () => {
 setup();
 await screen.findByRole('heading', { name: 'Indicadores do negócio' });
 const indicators = screen.getByRole('region', { name: 'Indicadores do negócio' });
 expect(await within(indicators).findAllByText('0')).toHaveLength(3);
 expect(within(indicators).getByText('Dado indisponível')).toBeInTheDocument();
 expect(screen.queryByText('Vamos cuidar do seu negócio?')).not.toBeInTheDocument();
 const navigation = screen.getByRole('navigation', { name: 'Navegação de Minha Gestão' });
 expect(within(navigation).getAllByRole('link').map(link => link.textContent)).toEqual(['Resumo', 'Clientes', 'Serviços', 'Agenda', 'Financeiro']);
});

it('creates, edits, searches, archives and restores a client with persisted history',async()=>{
 const f=setup(`/conta/gestao/${crmTenantA}/clientes`);fireEvent.click(await screen.findByRole('button',{name:'Cadastrar cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Cliente teste local'}});fireEvent.change(screen.getByLabelText('WhatsApp'),{target:{value:'67 99999-0000'}});fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));
 await screen.findByRole('heading',{name:'Cliente teste local'});expect(f.getState().clients[0]?.whatsapp).toBe('67999990000');
 fireEvent.click(screen.getByRole('button',{name:'Editar cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Cliente editado'}});fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));await screen.findByRole('heading',{name:'Cliente editado'});
 fireEvent.click(screen.getByRole('button',{name:'Arquivar cliente'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));await screen.findByRole('button',{name:'Restaurar cliente'});expect(f.getState().clients[0]?.archived_at).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Restaurar cliente'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));await screen.findByRole('button',{name:'Arquivar cliente'});fireEvent.click(screen.getByRole('button',{name:'Voltar aos clientes'}));
 fireEvent.change(screen.getByLabelText('Pesquisar clientes por nome ou contato'),{target:{value:'editado'}});fireEvent.click(screen.getByRole('button',{name:'Pesquisar clientes'}));await screen.findByText('Cliente editado');expect(f.getState().clients).toHaveLength(1);
});
it('retries a lost acknowledgement using the same request without duplicate clients',async()=>{
 const f=crmFixture({empty:true}),original=f.repo.command.bind(f.repo);const command=vi.fn().mockImplementationOnce(async(...args:Parameters<CrmRepository['command']>)=>{await original(...args);throw Error('lost acknowledgement');}).mockImplementation(original);f.repo.command=command;
 setup(`/conta/gestao/${crmTenantA}/clientes`,f.repo);fireEvent.click(await screen.findByRole('button',{name:'Cadastrar cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Sem duplicação'}});fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));await screen.findByRole('alert');expect(f.getState().clients).toHaveLength(1);
 fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));await screen.findByRole('heading',{name:'Sem duplicação'});expect(f.getState().clients).toHaveLength(1);expect(command.mock.calls[0]?.[4]).toBe(command.mock.calls[1]?.[4]);
});
it('blocks duplicate clicks and preserves a dirty form on close',async()=>{
 const f=crmFixture({empty:true});let finish!:(c:Client)=>void;const command=vi.fn().mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));f.repo.command=command;
 setup(`/conta/gestao/${crmTenantA}/clientes`,f.repo);fireEvent.click(await screen.findByRole('button',{name:'Cadastrar cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Rascunho'}});fireEvent.click(screen.getByRole('button',{name:'Fechar'}));expect(screen.getByRole('dialog')).toHaveTextContent('Descartar alterações?');fireEvent.click(screen.getByRole('button',{name:'Continuar editando'}));expect(screen.getByLabelText('Nome')).toHaveValue('Rascunho');
 const button=screen.getByRole('button',{name:'Salvar cliente'});fireEvent.click(button);fireEvent.click(button);expect(command).toHaveBeenCalledOnce();await act(async()=>finish({...f.getState().clients[0],id:'local',name:'Rascunho'} as Client));
});
it('does not show the former tenant data during business switching',async()=>{const f=crmFixture();setup(`/conta/gestao/${crmTenantA}/clientes`,f.repo);await screen.findByText('Cliente de demonstração');fireEvent.change(screen.getByLabelText('Meu negócio'),{target:{value:crmTenantB}});await screen.findByText('Autônomo de demonstração');expect(screen.queryByText('Cliente de demonstração')).not.toBeInTheDocument();});
it('discards a former-account response and hides all CRM on account switch',async()=>{const f=crmFixture();let finish!:(b:CrmBusiness[])=>void;f.repo.businesses=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue([]);const mounted=setup('/conta/gestao',f.repo);await waitFor(()=>expect(finish).toBeDefined());await act(async()=>mounted.emit({user:{id:'another-user',email:null,displayName:'Outra conta'}}));await screen.findByRole('link',{name:'Criar perfil profissional'});await act(async()=>finish([{id:crmTenantA,name:'Conta antiga',role:'owner',type:'empresa'}]));expect(screen.queryByText('Conta antiga')).not.toBeInTheDocument();});
it('creates an estimate, records status, creates one order and completes it without billing',async()=>{
 const f=crmFixture();setup(`/conta/gestao/${crmTenantA}/servicos`,f.repo);fireEvent.click(await screen.findByRole('button',{name:'Novo orçamento'}));await screen.findByRole('option',{name:'Cliente de demonstração'});fireEvent.change(screen.getByLabelText('Cliente'),{target:{value:f.getState().clients[0]!.id}});fireEvent.change(screen.getByLabelText('Título do orçamento'),{target:{value:'Trabalho privado'}});fireEvent.change(screen.getByLabelText('Descrição do item 1'),{target:{value:'Instalação particular'}});fireEvent.change(screen.getByLabelText('Quantidade 1'),{target:{value:'1,5'}});fireEvent.change(screen.getByLabelText('Valor unitário 1'),{target:{value:'19,90'}});expect(screen.getAllByText('R$ 29,85').length).toBeGreaterThan(0);fireEvent.click(screen.getByRole('button',{name:'Salvar orçamento'}));await screen.findByRole('heading',{name:'Trabalho privado'});
 fireEvent.click(screen.getByRole('button',{name:'Registrar como enviado'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));await screen.findByRole('button',{name:'Aprovar orçamento'});fireEvent.click(screen.getByRole('button',{name:'Aprovar orçamento'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));await screen.findByRole('button',{name:'Gerar serviço'});fireEvent.click(screen.getByRole('button',{name:'Gerar serviço'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));await screen.findByText('Este orçamento já possui um serviço. Consulte o andamento na lista de Serviços.');expect(f.getState().orders).toHaveLength(1);expect(f.getState().orders[0]?.total_cents).toBe(2985);
 fireEvent.click(screen.getByRole('button',{name:'Voltar aos serviços'}));fireEvent.click(screen.getByRole('button',{name:'Serviços'}));fireEvent.click(await screen.findByRole('button',{name:'Iniciar serviço'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));await screen.findByRole('button',{name:'Concluir serviço'});fireEvent.click(screen.getByRole('button',{name:'Concluir serviço'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));await screen.findByText('Concluído');expect(f.getState().orders[0]?.status).toBe('completed');
});

function CurrentRoute() {
 return <output aria-label="Rota atual">{useLocation().pathname}</output>;
}

it('keeps the selected business when navigating between Conta and Gestão', async () => {
 const work = createWorkFixtures(true);
 const [business] = await work.professional.listMine();
 work.professional.listMine = async () => [
  {...business!, id:crmTenantA, name:'Empresa da conta'},
  {...business!, id:crmTenantB, name:'Autônomo da conta'},
 ];
 const crm = crmFixture();
 render(<MemoryRouter initialEntries={['/conta']}>
  <CurrentRoute />
  <App authGateway={work.gateway} professionalRepository={work.professional} crmRepository={crm.repo} marketplaceRepository={marketplaceFixture()} messageRepository={null}/>
 </MemoryRouter>);
 const nav = within(screen.getByRole('navigation',{name:'Navegação principal'}));
 const account = nav.getByRole('link',{name:'Conta'});
 const management = nav.getByRole('link',{name:'Gestão'});
 fireEvent.change(await screen.findByLabelText('Perfil que você está vendo'), {target:{value:crmTenantB}});
 fireEvent.click(management);
 await waitFor(() => expect(screen.getByLabelText('Rota atual')).toHaveTextContent(`/conta/gestao/${crmTenantB}`));
 const businessSelector = await screen.findByLabelText('Meu negócio');
 expect(businessSelector).toHaveValue(crmTenantB);
 expect(management).toHaveAttribute('aria-current','page');
 expect(account).not.toHaveAttribute('aria-current');
 fireEvent.change(businessSelector, {target:{value:crmTenantA}});
 fireEvent.click(await screen.findByRole('link',{name:'Clientes'}));
 await screen.findByRole('button',{name:'Cadastrar cliente'});
 expect(management).toHaveAttribute('aria-current','page');
 fireEvent.click(account);
 expect(await screen.findByLabelText('Perfil que você está vendo')).toHaveValue(crmTenantA);
 fireEvent.click(management);
 expect(await screen.findByLabelText('Meu negócio')).toHaveValue(crmTenantA);
});

it('rejects a deep link to an unauthorized business without loading its workspace', async () => {
 const f = crmFixture({businesses:[]});
 const query = vi.spyOn(f.repo, 'query');
 setup(`/conta/gestao/${crmTenantB}/clientes`, f.repo);
 expect(await screen.findByText(/Não há acesso autorizado/)).toBeVisible();
 expect(screen.queryByRole('link',{name:'Criar perfil profissional'})).not.toBeInTheDocument();
 expect(query).not.toHaveBeenCalled();
});
