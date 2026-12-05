import{render,screen,fireEvent,waitFor,act,within}from'@testing-library/react';
import{MemoryRouter}from'react-router-dom';
import{expect,it,vi}from'vitest';
import{App}from'../../app/App';
import{createWorkFixtures}from'../../test/workFixtures';
import{marketplaceFixture}from'../../test/marketplaceFixtures';
import{crmFixture,crmTenantA,crmTenantB}from'../../test/crmFixture';
import{financeFixture,financeIncomeId,financeExpenseId}from'../../test/financeFixture';
import type{FinanceEntry,FinanceRepository}from'./model';
import type{AuthListener}from'../../auth/types';
function setup(options:{empty?:boolean;repo?:FinanceRepository;path?:string;completedOrder?:boolean}={}){const crm=crmFixture(),f=financeFixture({empty:options.empty,clients:()=>crm.getState().clients,orders:()=>crm.getState().orders}),work=createWorkFixtures(true);let emit:AuthListener=()=>{};work.gateway.subscribe=fn=>{emit=fn;return()=>{};};render(<MemoryRouter initialEntries={[options.path??`/conta/gestao/${crmTenantA}/financeiro`]}><App authGateway={work.gateway} professionalRepository={work.professional} crmRepository={crm.repo} financeRepository={options.repo??f.repo} marketplaceRepository={marketplaceFixture()} messageRepository={null}/></MemoryRouter>);return{...f,crm,emit};}
async function startEntry(description = 'Receita manual', kind = 'income', value = '150,00') {
  fireEvent.click(await screen.findByRole('button', { name: kind === 'income' ? 'Registrar entrada' : 'Registrar saída' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Descrição'), { target: { value: description } });
  fireEvent.change(within(dialog).getByLabelText('Valor (R$)'), { target: { value } });
  return within(dialog);
}
async function create(description = 'Receita manual', kind = 'income') {
  const form = await startEntry(description, kind);
  fireEvent.click(form.getByRole('button', { name: 'Salvar previsão' }));
  await screen.findByRole('heading', { name: description });
}
function kpi(label: string) {
  return within(screen.getByLabelText('Indicadores financeiros')).getByText(label, { selector: 'dt' }).nextElementSibling;
}
it('separates cash from forecasts and preserves five marketplace tabs',async()=>{setup();const cards=await screen.findByLabelText('Indicadores financeiros');expect(within(cards).getByText('R$ 50,00')).toBeInTheDocument();expect(within(cards).getByText('R$ 10,00')).toBeInTheDocument();expect(within(cards).getByText('R$ 40,00')).toBeInTheDocument();expect(within(screen.getByRole('navigation',{name:'Navegação principal'})).getAllByRole('link')).toHaveLength(5);});
it('blocks a missing migration without a fake write form',async()=>{const repo={query:vi.fn().mockRejectedValue({code:'PGRST202'}),command:vi.fn()} as FinanceRepository;setup({repo});expect(await screen.findByRole('alert')).toHaveTextContent('preparação');expect(screen.queryByRole('button',{name:'Registrar entrada'})).not.toBeInTheDocument();});
it('updates official aggregates without closing the details after each manual receipt', async () => {
  const fixture = setup({ empty: true });
  await create();
  await waitFor(() => expect(kpi('A receber')).toHaveTextContent('R$ 150,00'));
  expect(kpi('Recebido')).toHaveTextContent('R$ 0,00');
  const current = fixture.getRows()[0]!;
  expect(current.paid_cents).toBe(0);

  fireEvent.click(screen.getByRole('button', { name: 'Registrar recebimento' }));
  fireEvent.change(screen.getByLabelText('Valor da baixa (R$)'), { target: { value: '50,00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar recebimento' }));
  await within(await screen.findByRole('dialog', { name: 'Lançamento financeiro' })).findByText('Recebida parcialmente');
  await waitFor(() => expect(kpi('A receber')).toHaveTextContent('R$ 100,00'));
  expect(kpi('Recebido')).toHaveTextContent('R$ 50,00');

  fireEvent.click(screen.getByRole('button', { name: 'Registrar recebimento' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar recebimento' }));
  await within(await screen.findByRole('dialog', { name: 'Lançamento financeiro' })).findByText('Recebida');
  await waitFor(() => expect(kpi('A receber')).toHaveTextContent('R$ 0,00'));
  expect(kpi('Recebido')).toHaveTextContent('R$ 150,00');
  expect(fixture.getRows()).toMatchObject([{ id: current.id, version: 3, balance_cents: 0 }]);
  expect(fixture.getRows()[0]!.settlements?.map(item => item.amount_cents)).toEqual([5000, 10000]);
  expect(fixture.crm.getState().orders).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Editar lançamento' })).not.toBeInTheDocument();
});
it('supports expenses and category without treating creation as paid',async()=>{const f=setup({empty:true});await create('Compra de material','expense');expect(f.getRows()[0]!.category).toBe('other');expect(f.getRows()[0]!.paid_cents).toBe(0);expect(screen.getByRole('button',{name:'Registrar pagamento'})).toBeInTheDocument();});
it('rejects future and excessive manual cash before submitting',async()=>{const f=setup({path:`/conta/gestao/${crmTenantA}/financeiro?lancamento=${financeIncomeId}`});fireEvent.click(await screen.findByRole('button',{name:'Registrar recebimento'}));fireEvent.change(screen.getByLabelText('Valor da baixa (R$)'),{target:{value:'1000,00'}});fireEvent.submit(screen.getByRole('button',{name:'Confirmar recebimento'}).closest('form')!);expect(await screen.findByRole('alert')).toHaveTextContent('saldo pendente');expect(f.getRows()[0]!.paid_cents).toBe(5000);fireEvent.change(screen.getByLabelText('Valor da baixa (R$)'),{target:{value:'10,00'}});fireEvent.change(screen.getByLabelText('Data efetiva'),{target:{value:'2100-01-01'}});fireEvent.submit(screen.getByRole('button',{name:'Confirmar recebimento'}).closest('form')!);expect(await screen.findByRole('alert')).toHaveTextContent('já ocorreu');});
it('appends a reversal, cancels and restores the same entry preserving history',async()=>{const f=setup({path:`/conta/gestao/${crmTenantA}/financeiro?lancamento=${financeIncomeId}`});fireEvent.click(await screen.findByRole('button',{name:'Estornar baixa'}));fireEvent.change(screen.getByLabelText('Motivo'),{target:{value:'Estorno de homologação'}});fireEvent.click(screen.getByRole('button',{name:'Confirmar estorno'}));await screen.findByRole('button',{name:'Cancelar lançamento'});expect(f.getRows()[0]!.paid_cents).toBe(0);expect(f.getRows()[0]!.settlements).toHaveLength(2);fireEvent.click(screen.getByRole('button',{name:'Cancelar lançamento'}));fireEvent.change(screen.getByLabelText('Motivo'),{target:{value:'Cancelamento consentido'}});fireEvent.click(screen.getByRole('button',{name:'Confirmar cancelamento'}));fireEvent.click(await screen.findByRole('button',{name:'Restaurar lançamento'}));fireEvent.change(screen.getByLabelText('Motivo'),{target:{value:'Restaurar mesmo registro'}});fireEvent.click(screen.getByRole('button',{name:'Confirmar restauração'}));await screen.findByRole('button',{name:'Registrar recebimento'});expect(f.getRows()).toHaveLength(2);expect(f.getRows()[0]!.state).toBe('active');expect(f.getRows()[0]!.history).toHaveLength(5);});
it('filters list, searches descriptions and presents real monthly reports',async()=>{setup();fireEvent.click(await screen.findByRole('button',{name:'Lançamentos'}));await screen.findByText('Material de demonstração');fireEvent.click(screen.getByRole('button',{name:'Filtros'}));fireEvent.change(screen.getByLabelText('Tipo'),{target:{value:'expense'}});fireEvent.click(screen.getByRole('button',{name:'Aplicar filtros'}));await waitFor(()=>expect(screen.queryByText('Receita de demonstração')).not.toBeInTheDocument());fireEvent.click(screen.getByRole('button',{name:'Relatórios'}));expect(await screen.findByRole('heading',{name:'Evolução mensal'})).toBeInTheDocument();});
it('reuses nonce after a lost ACK and prevents double clicks',async()=>{const f=financeFixture({empty:true}),requests:string[]=[];let lost=true;const repo:FinanceRepository={...f.repo,async command(b,c,id,v,n,p){requests.push(n);const saved=await f.repo.command(b,c,id,v,n,p);if(lost){lost=false;throw{code:'TIMEOUT'};}return saved;}};setup({repo});await startEntry('ACK perdido','income','19,90');const save=screen.getByRole('button',{name:'Salvar previsão'});fireEvent.click(save);fireEvent.click(save);await screen.findByRole('alert');expect(requests).toHaveLength(1);expect(screen.getByLabelText('Descrição')).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Tentar confirmar novamente'}));await screen.findByRole('heading',{name:'ACK perdido'});expect(requests[0]).toBe(requests[1]);expect(f.getRows()).toHaveLength(1);});
it('hides previous business private records on switching',async()=>{setup();await screen.findByText('Receita de demonstração');fireEvent.change(screen.getByLabelText('Meu negócio'),{target:{value:crmTenantB}});await screen.findByText('Autônomo de demonstração');expect(screen.queryByText('Receita de demonstração')).not.toBeInTheDocument();});
it('drops an old account response after logout/account change',async()=>{let finish!:(v:FinanceEntry)=>void;const f=financeFixture(),repo:FinanceRepository={...f.repo,query:async<T,>(b:string,s:string,p?:Record<string,unknown>)=>s==='get'?await new Promise<FinanceEntry>(r=>{finish=r;}) as T:f.repo.query<T>(b,s,p)};const mounted=setup({repo,path:`/conta/gestao/${crmTenantA}/financeiro?lancamento=${financeIncomeId}`});await waitFor(()=>expect(finish).toBeDefined());mounted.crm.repo.businesses=vi.fn().mockResolvedValue([]);await act(async()=>mounted.emit({user:{id:'another-user',email:null,displayName:'Outra conta'}}));await act(async()=>finish({...f.getRows()[0]!,description:'Resposta privada antiga'}));expect(screen.queryByText('Resposta privada antiga')).not.toBeInTheDocument();});
it('requires explicit order income creation and reopens the same linked entry',async()=>{const cid='00000000-0000-4000-8000-00000000f101',order={id:'completed-order',business_id:crmTenantA,client_id:cid,client_name:'Cliente de demonstração',estimate_id:'estimate-original',title:'Serviço concluído',description:'Original preservado',total_cents:15000,status:'completed' as const,version:3,created_at:new Date().toISOString(),updated_at:new Date().toISOString()},f=financeFixture({empty:true,orders:()=>[order],clients:()=>[{id:cid,business_id:crmTenantA,name:'Cliente de demonstração'}]});const path=`/conta/gestao/${crmTenantA}/financeiro?ordem=${order.id}`;const mounted=renderOrder(f.repo,path);await screen.findByRole('button',{name:'Salvar previsão'});expect(f.getRows()).toHaveLength(0);fireEvent.click(screen.getByRole('button',{name:'Salvar previsão'}));await screen.findByRole('heading',{name:'Serviço concluído'});expect(f.getRows()).toHaveLength(1);expect(f.getRows()[0]!.paid_cents).toBe(0);expect(order.total_cents).toBe(15000);mounted.unmount();renderOrder(f.repo,path);expect(await screen.findByRole('button',{name:'Abrir lançamento existente'})).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Salvar previsão'})).not.toBeInTheDocument();expect(f.getRows()).toHaveLength(1);});
function renderOrder(repo:FinanceRepository,path:string){const work=createWorkFixtures(true),crm=crmFixture();return render(<MemoryRouter initialEntries={[path]}><App authGateway={work.gateway} professionalRepository={work.professional} crmRepository={crm.repo} financeRepository={repo} marketplaceRepository={marketplaceFixture()} messageRepository={null}/></MemoryRouter>);}
it('edits and cancels an untouched forecast while preserving its audit',async()=>{const f=setup({empty:true});await create('Previsão editável');fireEvent.click(screen.getByRole('button',{name:'Editar lançamento'}));fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Descrição'),{target:{value:'Previsão corrigida'}});fireEvent.click(screen.getByRole('button',{name:'Salvar alterações'}));await screen.findByRole('heading',{name:'Previsão corrigida'});fireEvent.click(screen.getByRole('button',{name:'Cancelar lançamento'}));fireEvent.change(screen.getByLabelText('Motivo'),{target:{value:'Previsão não realizada'}});fireEvent.click(screen.getByRole('button',{name:'Confirmar cancelamento'}));await screen.findByRole('button',{name:'Restaurar lançamento'});expect(f.getRows()[0]!.history).toHaveLength(3);expect(f.getRows()[0]!.paid_cents).toBe(0);});

it('renders large cent strings and the server result without Number coercion',async()=>{const f=financeFixture(),repo:FinanceRepository={...f.repo,async query<T>(b:string,s:string,p?:Record<string,unknown>){const value=await f.repo.query<T>(b,s,p);return(s==='summary'?{...value,received_cents:'9010000000000001',spent_cents:'0',result_cents:'9010000000000001'}:value) as T;}};setup({repo});const cards=await screen.findByLabelText('Indicadores financeiros');expect(within(cards).getAllByText('R$ 90.100.000.000.000,01')).toHaveLength(2);});

it('saves an expense as pending and records an effective payment only after explicit confirmation', async () => {
  const fixture = setup({ empty: true });
  const form = await startEntry('Material pago em parte', 'expense', '30,00');
  expect(form.getByText('Despesa')).toBeInTheDocument();
  fireEvent.change(form.getByLabelText('Categoria'), { target: { value: 'materials' } });
  fireEvent.change(form.getByLabelText('Situação financeira'), { target: { value: 'realized' } });
  fireEvent.click(form.getByRole('button', { name: 'Salvar e ir para a baixa' }));

  const cash = within(await screen.findByRole('dialog', { name: 'Registrar pagamento' }));
  expect(fixture.getRows()).toMatchObject([{ paid_cents: 0, balance_cents: 3000, category: 'materials', status: 'pending' }]);
  fireEvent.change(cash.getByLabelText('Valor da baixa (R$)'), { target: { value: '10.00' } });
  fireEvent.click(cash.getByRole('button', { name: 'Confirmar pagamento' }));
  const details = within(await screen.findByRole('dialog', { name: 'Lançamento financeiro' }));
  await details.findByText('Paga parcialmente');
  const [expense] = fixture.getRows();
  expect(expense).toMatchObject({ paid_cents: 1000, balance_cents: 2000, status: 'partial' });
  expect(expense!.settlements).toMatchObject([{ amount_cents: 1000, effective_date: fixture.today }]);
  await waitFor(() => expect(kpi('A pagar')).toHaveTextContent('R$ 20,00'));
  expect(kpi('Pago')).toHaveTextContent('R$ 10,00');
});

it('retries the same settlement after a lost acknowledgement without double counting', async () => {
  const fixture = financeFixture();
  const attempts: unknown[][] = [];
  const repo: FinanceRepository = {
    ...fixture.repo,
    async command(...args) {
      const saved = await fixture.repo.command(...args);
      attempts.push(args);
      if (attempts.length === 1) throw { code: 'TIMEOUT' };
      return saved;
    },
  };
  setup({ repo, path: `/conta/gestao/${crmTenantA}/financeiro?lancamento=${financeExpenseId}` });
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar pagamento' }));
  fireEvent.change(screen.getByLabelText('Valor da baixa (R$)'), { target: { value: '5,00' } });
  const confirm = screen.getByRole('button', { name: 'Confirmar pagamento' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await screen.findByRole('alert');
  expect(attempts).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Tentar confirmar novamente' }));
  await within(await screen.findByRole('dialog', { name: 'Lançamento financeiro' })).findByText('Paga parcialmente');
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toEqual(attempts[1]);
  const expense = fixture.getRows().find(row => row.id === financeExpenseId)!;
  expect(expense).toMatchObject({ paid_cents: 1500, balance_cents: 1500, version: 3 });
  expect(expense.settlements?.map(item => item.amount_cents)).toEqual([1000, 500]);
});

it('shows future due dates independently of the ten oldest pending items from the summary', async () => {
  const fixture = financeFixture({ empty: true });
  const dueDate = (offset: number) => new Date(Date.parse(fixture.today + 'T12:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
  for (const offset of [-12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, 2]) {
    await fixture.repo.command(crmTenantA, 'save', crypto.randomUUID(), 0, crypto.randomUUID(), {
      kind: 'income', description: offset === 2 ? 'Vence depois' : `Atrasada ${offset}`, total_cents: 3500, due_date: dueDate(offset),
    });
  }
  setup({ repo: fixture.repo });
  const upcoming = (await screen.findByRole('heading', { name: 'Próximos vencimentos' })).closest('section')!;
  const overdue = (await screen.findByRole('heading', { name: 'Contas atrasadas' })).closest('section')!;
  expect(await within(upcoming).findByText('Vence depois')).toBeInTheDocument();
  expect(within(overdue).getAllByRole('button', { name: /Ver detalhes/ })).toHaveLength(10);
  expect(within(overdue).queryByText('Vence depois')).not.toBeInTheDocument();
  expect(within(upcoming).queryByText(/Atrasada/)).not.toBeInTheDocument();
});

it('keeps pending, partial and cancelled entries filterable under their correct date basis', async () => {
  const fixture = financeFixture();
  const create = { kind: 'income', description: 'Receita cancelada', total_cents: 9900, due_date: fixture.today };
  const id = crypto.randomUUID();
  await fixture.repo.command(crmTenantA, 'save', id, 0, crypto.randomUUID(), create);
  await fixture.repo.command(crmTenantA, 'cancel', id, 1, crypto.randomUUID(), { reason: 'Motivo de teste' });
  await fixture.repo.command(crmTenantA, 'save', crypto.randomUUID(), 0, crypto.randomUUID(), { ...create, description: 'Receita pendente' });

  setup({ repo: fixture.repo });
  fireEvent.click(await screen.findByRole('button', { name: 'Lançamentos' }));
  expect(await screen.findByText('Receita cancelada')).toBeInTheDocument();
  expect(screen.getByText('Receita pendente')).toBeInTheDocument();
  expect(screen.getByText('Recebida parcialmente')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Filtros' }));
  fireEvent.change(screen.getByLabelText('Situação dos lançamentos'), { target: { value: 'cancelled' } });
  fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'cancelada' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
  expect(await screen.findByText('Receita cancelada')).toBeInTheDocument();
  expect(screen.queryByText('Receita pendente')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Filtros/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
  fireEvent.change(screen.getByLabelText('Período da lista'), { target: { value: 'cash' } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
  expect(await screen.findByText('Receita de demonstração')).toBeInTheDocument();
  expect(screen.queryByText('Receita cancelada')).not.toBeInTheDocument();
  expect(screen.queryByText('Receita pendente')).not.toBeInTheDocument();
});

it('blocks unauthorized repositories without rendering entry actions', async () => {
  const repo: FinanceRepository = { query: vi.fn().mockRejectedValue({ code: '42501' }), command: vi.fn() };
  setup({ repo });
  expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem acesso à gestão deste negócio');
  expect(screen.queryByRole('button', { name: 'Registrar entrada' })).not.toBeInTheDocument();
  expect(repo.command).not.toHaveBeenCalled();
});

it('keeps the Resumo shortcut and lets the user choose expense without writing anything', async () => {
  const fixture = setup({ empty: true, path: `/conta/gestao/${crmTenantA}/financeiro?novo=1` });
  const chooser = within(await screen.findByRole('dialog', { name: 'Novo lançamento' }));
  fireEvent.click(chooser.getByRole('button', { name: 'Registrar saída' }));
  const expense = within(await screen.findByRole('dialog', { name: 'Registrar saída' }));
  expect(expense.getByText('Despesa')).toBeInTheDocument();
  expect(expense.getByLabelText('Categoria')).toBeInTheDocument();
  expect(fixture.getRows()).toHaveLength(0);
});

it('removes an open private finance detail on logout', async () => {
  const fixture = setup({ path: `/conta/gestao/${crmTenantA}/financeiro?lancamento=${financeIncomeId}` });
  await screen.findByRole('heading', { name: 'Receita de demonstração' });
  await act(async () => fixture.emit(null));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Lançamento financeiro' })).not.toBeInTheDocument());
  expect(screen.queryByText('Receita de demonstração')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Registrar entrada' })).not.toBeInTheDocument();
});
