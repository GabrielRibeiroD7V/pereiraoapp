import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter,useLocation} from 'react-router-dom';
import {expect,it,vi} from 'vitest';
import {App} from '../app/App';
import {createWorkFixtures} from '../test/workFixtures';
import {marketplaceFixture} from '../test/marketplaceFixtures';
import {crmFixture,crmTenantA,crmTenantB} from '../test/crmFixture';
import type {CrmRepository,Client,CrmBusiness,Estimate,Order} from './model';
import type {AuthListener} from '../auth/types';
function setup(path=`/conta/gestao/${crmTenantA}`,repo?:CrmRepository){const f=crmFixture({empty:true}),work=createWorkFixtures(true);let emit:AuthListener=()=>{};work.gateway.subscribe=listener=>{emit=listener;return()=>{};};render(<MemoryRouter initialEntries={[path]}><App authGateway={work.gateway} professionalRepository={work.professional} crmRepository={repo??f.repo} marketplaceRepository={marketplaceFixture()} messageRepository={null}/></MemoryRouter>);return{...f,emit:(...args:Parameters<AuthListener>)=>emit(...args)};}
it('does not expose the card or operational forms before migration/authorization',async()=>{const repo={businesses:vi.fn().mockRejectedValue({code:'PGRST202'}),query:vi.fn(),command:vi.fn()} as CrmRepository;setup('/conta/gestao',repo);expect(await screen.findByRole('alert')).toHaveTextContent('preparação');expect(screen.queryByRole('button',{name:'Novo cliente'})).not.toBeInTheDocument();expect(repo.query).not.toHaveBeenCalled();});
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
 const f=setup(`/conta/gestao/${crmTenantA}/clientes`);fireEvent.click(await screen.findByRole('button',{name:'Novo cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Cliente teste local'}});fireEvent.change(screen.getByLabelText('WhatsApp'),{target:{value:'67 99999-0000'}});fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));
 await screen.findByRole('heading',{name:'Cliente teste local'});expect(f.getState().clients[0]?.whatsapp).toBe('67999990000');
 fireEvent.click(screen.getByRole('button',{name:'Editar cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Cliente editado'}});fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));await screen.findByRole('heading',{name:'Cliente editado'});
 await confirm('Arquivar cliente','Confirmar arquivamento');await screen.findByRole('button',{name:'Restaurar cliente'});expect(f.getState().clients[0]?.archived_at).toBeTruthy();
 await confirm('Restaurar cliente','Confirmar restauração');await screen.findByRole('button',{name:'Arquivar cliente'});fireEvent.click(screen.getByRole('button',{name:'Voltar aos clientes'}));
 fireEvent.change(screen.getByLabelText('Pesquisar clientes por nome ou contato'),{target:{value:'editado'}});fireEvent.click(screen.getByRole('button',{name:'Pesquisar clientes'}));await screen.findByText('Cliente editado');expect(f.getState().clients).toHaveLength(1);
});
it('retries a lost acknowledgement using the same request without duplicate clients',async()=>{
 const f=crmFixture({empty:true}),original=f.repo.command.bind(f.repo);const command=vi.fn().mockImplementationOnce(async(...args:Parameters<CrmRepository['command']>)=>{await original(...args);throw Error('lost acknowledgement');}).mockImplementation(original);f.repo.command=command;
 setup(`/conta/gestao/${crmTenantA}/clientes`,f.repo);fireEvent.click(await screen.findByRole('button',{name:'Novo cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Sem duplicação'}});fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));await screen.findByRole('alert');expect(f.getState().clients).toHaveLength(1);
 fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));await screen.findByRole('heading',{name:'Sem duplicação'});expect(f.getState().clients).toHaveLength(1);expect(command.mock.calls[0]?.[4]).toBe(command.mock.calls[1]?.[4]);
});
it('blocks duplicate clicks and preserves a dirty form on close',async()=>{
 const f=crmFixture({empty:true});let finish!:(c:Client)=>void;const command=vi.fn().mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));f.repo.command=command;
 setup(`/conta/gestao/${crmTenantA}/clientes`,f.repo);fireEvent.click(await screen.findByRole('button',{name:'Novo cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Rascunho'}});fireEvent.click(screen.getByRole('button',{name:'Fechar'}));expect(screen.getByRole('dialog')).toHaveTextContent('Descartar alterações?');fireEvent.click(screen.getByRole('button',{name:'Continuar editando'}));expect(screen.getByLabelText('Nome')).toHaveValue('Rascunho');
 const button=screen.getByRole('button',{name:'Salvar cliente'});fireEvent.click(button);fireEvent.click(button);expect(command).toHaveBeenCalledOnce();await act(async()=>finish({...f.getState().clients[0],id:'local',name:'Rascunho'} as Client));
});
it('does not show the former tenant data during business switching',async()=>{const f=crmFixture();setup(`/conta/gestao/${crmTenantA}/clientes`,f.repo);await screen.findByText('Cliente de demonstração');fireEvent.change(screen.getByLabelText('Meu negócio'),{target:{value:crmTenantB}});await screen.findByText('Autônomo de demonstração');expect(screen.queryByText('Cliente de demonstração')).not.toBeInTheDocument();});
it('discards a former-account response and hides all CRM on account switch',async()=>{const f=crmFixture();let finish!:(b:CrmBusiness[])=>void;f.repo.businesses=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue([]);const mounted=setup('/conta/gestao',f.repo);await waitFor(()=>expect(finish).toBeDefined());await act(async()=>mounted.emit({user:{id:'another-user',email:null,displayName:'Outra conta'}}));await screen.findByRole('link',{name:'Criar perfil profissional'});await act(async()=>finish([{id:crmTenantA,name:'Conta antiga',role:'owner',type:'empresa'}]));expect(screen.queryByText('Conta antiga')).not.toBeInTheDocument();});
async function confirm(action: string, label: string) {
 fireEvent.click(await screen.findByRole('button', { name: action }));
 const dialog = within(screen.getByRole('dialog'));
 expect(dialog.queryByRole('textbox')).not.toBeInTheDocument();
 expect(dialog.getByRole('button', { name: 'Voltar' })).toBeEnabled();
 fireEvent.click(dialog.getByRole('button', { name: label }));
}
const servicePath = '/conta/gestao/' + crmTenantA + '/servicos';

it('saves multiple exact items and completes only one order without billing', async () => {
 const f = crmFixture();
 setup(servicePath, f.repo);
 fireEvent.click(await screen.findByRole('button', { name: 'Novo orçamento' }));
 await screen.findByRole('option', { name: 'Cliente de demonstração' });
 fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: f.getState().clients[0]!.id } });
 fireEvent.change(screen.getByLabelText('Título do orçamento'), { target: { value: 'Trabalho privado' } });
 fireEvent.change(screen.getByLabelText('Descrição do item 1'), { target: { value: 'Instalação particular' } });
 fireEvent.change(screen.getByLabelText('Quantidade 1'), { target: { value: '62' } });
 fireEvent.change(screen.getByLabelText('Valor unitário 1'), { target: { value: '19,90' } });
 fireEvent.click(screen.getByRole('button', { name: 'Adicionar item' }));
 fireEvent.change(screen.getByLabelText('Descrição do item 2'), { target: { value: 'Material' } });
 fireEvent.change(screen.getByLabelText('Quantidade 2'), { target: { value: '1,5' } });
 fireEvent.change(screen.getByLabelText('Valor unitário 2'), { target: { value: '2.57' } });
 expect(screen.getByText('R$ 1.233,80')).toBeInTheDocument();
 expect(screen.getByText('R$ 3,86')).toBeInTheDocument();
 expect(screen.getByLabelText('Total do orçamento')).toHaveTextContent('R$ 1.237,66');
 fireEvent.click(screen.getByRole('button', { name: 'Salvar orçamento' }));
 await screen.findByRole('heading', { name: 'Trabalho privado' });

 await confirm('Registrar como enviado', 'Confirmar envio');
 await confirm('Aprovar orçamento', 'Confirmar aprovação');
 await confirm('Gerar serviço', 'Confirmar criação');
 await screen.findByRole('button', { name: 'Iniciar serviço' });
 const [created] = f.getState().orders;
 expect(created?.total_cents).toBe(123766);
 expect(f.getState().orders).toHaveLength(1);
 expect(screen.getByRole('link', { name: 'Agendar atendimento' })).toHaveAttribute('href',
  expect.stringContaining('ordem=' + created!.id));
 expect(screen.queryByRole('link', { name: 'Registrar recebimento no Financeiro' })).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('link', { name: 'Ver orçamento' }));
 expect(await screen.findByRole('link', { name: 'Ver ordem de serviço' })).toBeInTheDocument();
 expect(screen.queryByRole('button', { name: 'Gerar serviço' })).not.toBeInTheDocument();
 expect(screen.queryByRole('button', { name: 'Cancelar orçamento' })).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('link', { name: 'Ver ordem de serviço' }));

 await confirm('Iniciar serviço', 'Confirmar início');
 await confirm('Concluir serviço', 'Confirmar conclusão');
 expect(await screen.findByRole('link', { name: 'Registrar recebimento no Financeiro' })).toHaveAttribute('href',
   '/conta/gestao/' + crmTenantA + '/financeiro?ordem=' + created!.id);
 expect(f.getState().orders).toMatchObject([{ id: created!.id, status: 'completed', version: 3 }]);
 expect(f.audit.filter(event => event.command === 'order_create')).toHaveLength(1);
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
 await screen.findByRole('button',{name:'Novo cliente'});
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

it('filters archived clients before showing contact links, and restores them without prompting for a reason', async () => {
 const f = crmFixture();
 const [client] = f.getState().clients;
 await f.repo.command(crmTenantA, 'client_save', client!.id, 1, crypto.randomUUID(),
  { name: 'Maria Arquivada', phone: '6733332222', whatsapp: '67999991234', email: 'maria@example.invalid', address: 'Endereço histórico' });
 await f.repo.command(crmTenantA, 'client_archive', client!.id, 2, crypto.randomUUID(), { archived: true });
 const active = crypto.randomUUID();
 await f.repo.command(crmTenantA, 'client_save', active, 0, crypto.randomUUID(), { name: 'Outra cliente ativa' });

 setup('/conta/gestao/' + crmTenantA + '/clientes', f.repo);
 await screen.findByRole('link', { name: 'Outra cliente ativa' });
 expect(screen.queryByRole('link', { name: 'Maria Arquivada' })).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button', { name: 'Arquivados' }));
 const search = await screen.findByRole('searchbox', { name: 'Pesquisar clientes por nome ou contato' });
 fireEvent.change(search, { target: { value: '(67) 99999-1234' } });
 fireEvent.click(screen.getByRole('button', { name: 'Pesquisar clientes' }));
 expect(await screen.findByRole('link', { name: 'Maria Arquivada' })).toBeInTheDocument();
 expect(screen.queryByRole('link', { name: 'Outra cliente ativa' })).not.toBeInTheDocument();
 expect(screen.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/5567999991234');
 expect(screen.getByRole('link', { name: '6733332222' })).toHaveAttribute('href', 'tel:+556733332222');
 await confirm('Restaurar cliente', 'Confirmar restauração');
 await screen.findByRole('heading', { name: 'Nenhum cliente arquivado' });
 expect(f.getState().clients.find(row => row.id === client!.id)).toMatchObject({
   archived_at: null, address: 'Endereço histórico', version: 4,
 });
});

it.each([
 ['draft', 'Cancelar orçamento', 'Confirmar cancelamento', 'Cancelado'],
 ['sent', 'Recusar orçamento', 'Confirmar recusa', 'Recusado'],
])('records the %s estimate transition without a reason field', async (initial, label, nextLabel, stateLabel) => {
 const f = crmFixture();
 const [existing] = f.getState().estimates;
 if (initial === 'sent') await f.repo.command(crmTenantA, 'estimate_status', existing!.id, 1, crypto.randomUUID(), { status: 'sent' });
 const command = vi.spyOn(f.repo, 'command');
 setup(servicePath + '?orcamento=' + existing!.id, f.repo);
 await confirm(label, nextLabel);
 await screen.findByText(stateLabel, { exact: true });
 expect(command).toHaveBeenCalledOnce();
 expect(command.mock.calls[0]?.[5]).toEqual({ status: initial === 'draft' ? 'cancelled' : 'refused' });
 expect(f.getState().estimates[0]?.total_cents).toBe(existing!.total_cents);
});

async function seedOrder(repo: CrmRepository, estimate: Estimate) {
 await repo.command(crmTenantA, 'estimate_status', estimate.id, estimate.version, crypto.randomUUID(), { status: 'sent' });
 await repo.command(crmTenantA, 'estimate_status', estimate.id, estimate.version + 1, crypto.randomUUID(), { status: 'approved' });
 return repo.command<Order>(crmTenantA, 'order_create', crypto.randomUUID(), estimate.version + 2, crypto.randomUUID(), { estimate_id: estimate.id });
}

it('cancels a linked order without a reason and hides its private detail when the session ends', async () => {
 const f = crmFixture();
 const order = await seedOrder(f.repo, f.getState().estimates[0]!);
 const command = vi.spyOn(f.repo, 'command');
 const mounted = setup(servicePath + '?aba=ordens&ordem=' + order.id, f.repo);
 await confirm('Cancelar serviço', 'Confirmar cancelamento');
 await screen.findByText('Cancelado', { exact: true });
 expect(command.mock.calls[0]?.[5]).toEqual({ status: 'cancelled' });
 expect(f.getState().orders).toMatchObject([{ id: order.id, estimate_id: order.estimate_id, version: 2, status: 'cancelled' }]);
 expect(screen.queryByRole('button', { name: 'Iniciar serviço' })).not.toBeInTheDocument();
 await act(async () => mounted.emit(null));
 await waitFor(() => expect(screen.queryByText(order.title)).not.toBeInTheDocument());
});

it('uses the original request when generating an order loses its response', async () => {
 const f = crmFixture(), [estimate] = f.getState().estimates;
 await f.repo.command(crmTenantA, 'estimate_status', estimate!.id, 1, crypto.randomUUID(), { status: 'sent' });
 await f.repo.command(crmTenantA, 'estimate_status', estimate!.id, 2, crypto.randomUUID(), { status: 'approved' });
 const commit = f.repo.command.bind(f.repo);
 const command = vi.spyOn(f.repo, 'command').mockImplementationOnce(async (...args) => {
   await commit(...args);
   throw { code: 'TIMEOUT' };
 });
 setup(servicePath + '?orcamento=' + estimate!.id, f.repo);
 await confirm('Gerar serviço', 'Confirmar criação');
 await within(screen.getByRole('dialog')).findByRole('alert');
 fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar criação' }));
 await screen.findByRole('button', { name: 'Iniciar serviço' });
 expect(command.mock.calls).toHaveLength(2);
 expect(command.mock.calls[0]).toEqual(command.mock.calls[1]);
 expect(f.getState().orders).toHaveLength(1);
 expect(f.audit.filter(event => event.command === 'order_create')).toHaveLength(1);
});
