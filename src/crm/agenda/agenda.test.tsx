import{render,screen,fireEvent,waitFor,act,within}from'@testing-library/react';
import{MemoryRouter}from'react-router-dom';
import{expect,it,vi}from'vitest';
import{App}from'../../app/App';
import{createWorkFixtures}from'../../test/workFixtures';
import{marketplaceFixture}from'../../test/marketplaceFixtures';
import{crmFixture,crmTenantA,crmTenantB}from'../../test/crmFixture';
import{agendaFixture}from'../../test/agendaFixture';
import type{AgendaRepository,AgendaContext}from'./model';
import{localDateTime}from'./model';
import type{AuthListener}from'../../auth/types';
function setup(options:{empty?:boolean;repo?:AgendaRepository;path?:string}={}){const crm=crmFixture(),f=agendaFixture({empty:options.empty,clients:()=>crm.getState().clients,orders:()=>crm.getState().orders}),work=createWorkFixtures(true);let emit:AuthListener=()=>{};work.gateway.subscribe=fn=>{emit=fn;return()=>{};};render(<MemoryRouter initialEntries={[options.path??`/conta/gestao/${crmTenantA}/agenda`]}><App authGateway={work.gateway} professionalRepository={work.professional} crmRepository={crm.repo} agendaRepository={options.repo??f.repo} marketplaceRepository={marketplaceFixture()} messageRepository={null}/></MemoryRouter>);return{...f,crm,emit};}
async function fill(title='Visita privada'){fireEvent.click(await screen.findByRole('button',{name:'Novo agendamento'}));await screen.findByRole('option',{name:'Cliente de demonstração'});fireEvent.change(screen.getByLabelText('Cliente'),{target:{value:'00000000-0000-4000-8000-00000000f101'}});fireEvent.change(screen.getByLabelText('Título do atendimento'),{target:{value:title}});const today=localDateTime(new Date(),'America/Campo_Grande').slice(0,10);fireEvent.change(screen.getByLabelText('Início'),{target:{value:today+'T09:00'}});fireEvent.change(screen.getByLabelText('Término'),{target:{value:today+'T10:00'}});}
it('enables four agenda views backed by the same records and preserves Financeiro navigation',async()=>{const f=setup();await screen.findByText('Visita técnica de demonstração');for(const name of['Semanal','Diário','Lista','Mensal']){fireEvent.click(screen.getByRole('button',{name}));expect(await screen.findByText('Visita técnica de demonstração')).toBeInTheDocument();}expect(screen.getAllByText('Visita técnica de demonstração')).toHaveLength(1);expect(f.getRows()).toHaveLength(1);expect(within(screen.getByRole('navigation',{name:'Navegação principal'})).getAllByRole('link')).toHaveLength(5);});
it('safely reports missing backend without offering a fake operational form',async()=>{const repo={query:vi.fn().mockRejectedValue({code:'PGRST202'}),command:vi.fn()} as AgendaRepository;setup({repo});expect(await screen.findByRole('alert')).toHaveTextContent('preparação');expect(screen.queryByRole('button',{name:'Novo agendamento'})).not.toBeInTheDocument();});
it('creates, reschedules, starts and completes without changing any service order',async()=>{const f=setup({empty:true});await fill();fireEvent.click(screen.getByRole('button',{name:'Salvar agendamento'}));await screen.findByRole('heading',{name:'Visita privada'});expect(f.getRows()).toHaveLength(1);fireEvent.click(screen.getByRole('button',{name:'Editar ou reagendar'}));fireEvent.change(screen.getByLabelText('Título do atendimento'),{target:{value:'Visita reagendada'}});const day=localDateTime(new Date(),'America/Campo_Grande').slice(0,10);fireEvent.change(screen.getByLabelText('Início'),{target:{value:day+'T10:00'}});fireEvent.change(screen.getByLabelText('Término'),{target:{value:day+'T11:00'}});fireEvent.click(screen.getByRole('button',{name:'Salvar agendamento'}));await screen.findByRole('heading',{name:'Visita reagendada'});fireEvent.click(screen.getByRole('button',{name:'Iniciar atendimento'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar início'}));await waitFor(()=>expect(f.getRows()[0]!.status).toBe('in_progress'));fireEvent.click(await screen.findByRole('button',{name:'Concluir atendimento'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar conclusão'}));await waitFor(()=>expect(f.getRows()[0]!.status).toBe('completed'));expect(await within(await screen.findByRole('dialog', { name: 'Atendimento' })).findByText('Concluído', { exact: true, selector: 'span' })).toBeInTheDocument();expect(f.crm.getState().orders).toHaveLength(0);});
it('requires explicit reviewed overlap and preserves both appointments',async()=>{const f=setup();await fill('Atendimento simultâneo');fireEvent.click(screen.getByRole('button',{name:'Salvar agendamento'}));await screen.findByRole('heading',{name:'Há sobreposição de horários'});expect(f.getRows()).toHaveLength(1);expect(screen.getByRole('button',{name:'Confirmar e salvar com sobreposição'})).toBeDisabled();fireEvent.click(screen.getByLabelText('Revisei os horários e quero manter a sobreposição'));fireEvent.click(screen.getByRole('button',{name:'Confirmar e salvar com sobreposição'}));await screen.findByRole('heading',{name:'Atendimento simultâneo'});expect(f.getRows()).toHaveLength(2);});
it('warns outside working hours without blocking the appointment',async()=>{setup({empty:true});await fill();const day=localDateTime(new Date(),'America/Campo_Grande').slice(0,10);fireEvent.change(screen.getByLabelText('Início'),{target:{value:day+'T12:00'}});fireEvent.change(screen.getByLabelText('Término'),{target:{value:day+'T13:00'}});expect(screen.getByRole('status')).toHaveTextContent('fora do expediente');expect(screen.getByRole('button',{name:'Salvar agendamento'})).toBeEnabled();});
it('reuses the existing client creation form and keeps appointment draft fields',async()=>{setup({empty:true});await fill('Visita com cliente novo');fireEvent.click(screen.getByRole('button',{name:'Cadastrar novo cliente'}));fireEvent.change(screen.getByLabelText('Nome'),{target:{value:'Cliente criado no fluxo existente'}});fireEvent.click(screen.getByRole('button',{name:'Salvar cliente'}));await screen.findByLabelText('Título do atendimento');expect(screen.getByLabelText('Título do atendimento')).toHaveValue('Visita com cliente novo');expect(screen.getByLabelText('Cliente')).not.toHaveValue('00000000-0000-4000-8000-00000000f101');});
it('retries a lost acknowledgement with the same nonce and avoids duplicates',async()=>{const f=agendaFixture({empty:true}),original=f.repo.command.bind(f.repo);const command=vi.fn().mockImplementationOnce(async(...args:Parameters<AgendaRepository['command']>)=>{await original(...args);throw Error('lost ack');}).mockImplementation(original);f.repo.command=command;setup({repo:f.repo});await fill();fireEvent.click(screen.getByRole('button',{name:'Salvar agendamento'}));await screen.findByRole('alert');fireEvent.click(screen.getByRole('button',{name:'Salvar agendamento'}));await screen.findByRole('heading',{name:'Visita privada'});expect(command.mock.calls[0]![4]).toBe(command.mock.calls[1]![4]);expect(f.getRows()).toHaveLength(1);});
it('does not keep the former business appointments while switching tenant',async()=>{setup();await screen.findByText('Visita técnica de demonstração');fireEvent.change(screen.getByLabelText('Meu negócio'),{target:{value:crmTenantB}});await screen.findByText('Autônomo de demonstração');expect(screen.queryByText('Visita técnica de demonstração')).not.toBeInTheDocument();});
it('drops an old account response instead of exposing a late private agenda',async()=>{const f=agendaFixture();let finish!:(value:AgendaContext)=>void;f.repo.query=vi.fn().mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const mounted=setup({repo:f.repo});await waitFor(()=>expect(finish).toBeDefined());mounted.crm.repo.businesses=vi.fn().mockResolvedValue([]);await act(async()=>mounted.emit({user:{id:'different-session-user',email:null,displayName:'Outra identidade'}}));await act(async()=>finish(f.contexts[crmTenantA]!));expect(screen.queryByText('Visita técnica de demonstração')).not.toBeInTheDocument();});
it('cancels with history retained and offers no deletion or automatic notifications',async()=>{const f=setup({path:`/conta/gestao/${crmTenantA}/agenda?atendimento=00000000-0000-4000-8000-00000000a201`});await screen.findByRole('heading',{name:'Visita técnica de demonstração'});fireEvent.click(screen.getByRole('button',{name:'Cancelar atendimento'}));fireEvent.click(screen.getByRole('button',{name:'Confirmar cancelamento'}));await waitFor(()=>expect(f.getRows()[0]!.status).toBe('cancelled'));expect(f.getRows()).toHaveLength(1);expect(screen.queryByRole('button',{name:/Excluir/})).not.toBeInTheDocument();});

it('paginates client choices without accidentally submitting an appointment form',async()=>{const f=setup({empty:true}),first=f.crm.getState().clients[0]!;for(let i=0;i<25;i++)await f.crm.repo.command(crmTenantA,'client_save',crypto.randomUUID(),0,crypto.randomUUID(),{...first,name:'Cliente extra '+i});await fill();const form=screen.getByRole('dialog');fireEvent.click(within(form).getAllByRole('button',{name:'Próxima'})[0]!);await waitFor(()=>expect(form).toHaveTextContent('Página 2'));expect(f.getRows()).toHaveLength(0);expect(screen.getByLabelText('Título do atendimento')).toHaveValue('Visita privada');});

it('keeps the today summary independent of applied filters and restores the live day', async () => {
  setup();
  expect(await screen.findByText('1 atendimento', { exact: true })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Diário' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
  fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'cancelled' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pesquisar' }));
  expect(await screen.findByRole('heading', { name: 'Nenhum atendimento neste período' })).toBeVisible();
  expect(await screen.findByText('1 atendimento', { exact: true })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Ver hoje' }));
  expect(await screen.findByText('Visita técnica de demonstração')).toBeVisible();
});

it('retains a slot across midnight on both business dates without counting its exact end day', async () => {
  const start = localDateTime(new Date(), 'America/Campo_Grande').slice(0, 10);
  const fixture = agendaFixture({ empty: true });
  const reference = new Date(start + 'T12:00:00Z');
  reference.setUTCDate(reference.getUTCDate() - ((reference.getUTCDay() + 6) % 7));
  const monday = reference.toISOString().slice(0, 10);
  reference.setUTCDate(reference.getUTCDate() + 1);
  const tuesday = reference.toISOString().slice(0, 10);
  reference.setUTCDate(reference.getUTCDate() + 1);
  const wednesday = reference.toISOString().slice(0, 10);
  await fixture.repo.command(crmTenantA, 'save', crypto.randomUUID(), 0, crypto.randomUUID(), {
    client_id: '00000000-0000-4000-8000-00000000f101',
    title: 'Atendimento noturno',
    starts_at: monday + 'T23:00:00-04:00',
    ends_at: wednesday + 'T00:00:00-04:00',
  });
  setup({ repo: fixture.repo });
  fireEvent.change(await screen.findByLabelText('Data de referência'), { target: { value: tuesday } });
  fireEvent.click(screen.getByRole('button', { name: 'Semanal' }));
  expect(await screen.findAllByText('Atendimento noturno')).toHaveLength(2);
  expect(screen.getByText('Continuação')).toBeVisible();
});

it('uses the one-hour suggestion only until the end is entered explicitly', async () => {
  setup({ empty: true });
  await fill();
  const day = localDateTime(new Date(), 'America/Campo_Grande').slice(0, 10);
  // Reopen to reset the explicit end edit performed by fill.
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Descartar alterações' }));
  fireEvent.click(screen.getByRole('button', { name: 'Novo agendamento' }));
  fireEvent.change(screen.getByLabelText('Início'), { target: { value: day + 'T13:30' } });
  expect(screen.getByLabelText('Término')).toHaveValue(day + 'T14:30');
  fireEvent.change(screen.getByLabelText('Término'), { target: { value: day + 'T16:30' } });
  fireEvent.change(screen.getByLabelText('Início'), { target: { value: day + 'T14:00' } });
  expect(screen.getByLabelText('Término')).toHaveValue(day + 'T16:30');
});
