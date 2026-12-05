import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Plus, SlidersHorizontal, Wallet } from 'lucide-react';
import { addDays } from '../agenda/model';
import { useCrmRead } from '../hooks';
import type { Client, ClientHistory, Page } from '../model';
import { LoadState, Pages } from '../shared';
import { Modal } from '../../components/Modal';
import { useFinanceRead } from './FinanceProvider';
import { EntryForm } from './EntryForm';
import { EntryDetail } from './EntryDetail';
import { financeMoney as money, categories, dateLabel, monthRange, statusLabel, validRange } from './model';
import type { FinanceContext, FinanceEntry, FinanceOrder, FinanceSummary, Kind } from './model';
import './finance.scss';

const tabs = { summary: 'Visão financeira', entries: 'Lançamentos', reports: 'Relatórios' } as const;
const defaultFilters = { q: '', kind: '', status: '', category: '', client_id: '', basis: 'due' };

export function FinanceSection({ business }: { business: string }) {
  const context = useFinanceRead<FinanceContext>(business, 'context');
  return <section className="crm-section finance-section">
    <header className="crm-section-heading"><h2>Financeiro</h2></header>
    <LoadState {...context} retry={context.refresh} />
    {context.data && <FinanceWorkspace business={business} context={context.data} />}
  </section>;
}

function FinanceWorkspace({ business, context }: { business: string; context: FinanceContext }) {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<keyof typeof tabs>('summary');
  const [query, setQuery] = useState(() => ({ ...monthRange(context.today), ...defaultFilters }));
  const [draft, setDraft] = useState(query);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [settleEntry, setSettleEntry] = useState<string>();
  const payload = { from: query.from, to: query.to, q: query.q, kind: query.kind,
    category: query.category, client_id: query.client_id || null };
  const summary = useFinanceRead<FinanceSummary>(business, 'summary', payload, tab !== 'entries');
  const list = useFinanceRead<Page<FinanceEntry>>(business, 'list',
    { ...payload, status: query.status, basis: query.basis, page }, tab === 'entries');
  const upcoming = useFinanceRead<Page<FinanceEntry>>(business, 'list', {
    ...payload, from: context.today, to: addDays(context.today, 29), status: 'open', basis: 'due', page: 1,
  }, tab === 'summary');
  const selected = params.get('lancamento');
  const orderId = params.get('ordem');
  const create = params.get('novo');
  const kind = create === 'receita' ? 'income' : create === 'despesa' ? 'expense' : undefined;
  const filterCount = [query.q, query.kind, query.category, query.client_id,
    tab === 'entries' && query.status,
    tab === 'entries' && query.basis === 'cash'].filter(Boolean).length;
  const patchDraft = (value: Partial<typeof draft>) => setDraft(fields => ({ ...fields, ...value }));

  function open(id?: string) {
    const next = new URLSearchParams(params);
    next.delete('novo');
    next.delete('lancamento');
    next.delete('ordem');
    if (id) next.set('lancamento', id);
    setParams(next);
  }

  function start(kind: Kind) {
    const next = new URLSearchParams(params);
    next.delete('lancamento');
    next.delete('ordem');
    next.set('novo', kind === 'income' ? 'receita' : 'despesa');
    setParams(next, { replace: create === '1' });
  }

  function refresh() {
    summary.refresh();
    list.refresh();
    upcoming.refresh();
  }

  function saved(entry: FinanceEntry, registerCash: boolean) {
    setSettleEntry(registerCash ? entry.id : undefined);
    open(entry.id);
    refresh();
  }

  function switchTab(value: keyof typeof tabs) {
    setTab(value);
    setFiltersOpen(false);
  }

  return <>
    <EntryActions start={start} />
    <div className="crm-subtabs finance-tabs" role="group" aria-label="Visualização financeira">
      {(Object.keys(tabs) as (keyof typeof tabs)[]).map(value => <button key={value} aria-pressed={tab === value}
        onClick={() => switchTab(value)}>{tabs[value]}</button>)}
    </div>
    <div className="finance-period">
      <span>{dateLabel(query.from)} a {dateLabel(query.to)}</span>
      <button className="button button--secondary" aria-expanded={filtersOpen} aria-controls="finance-filters"
        onClick={() => setFiltersOpen(value => !value)}>
        <SlidersHorizontal size={16} aria-hidden="true" />Filtros{filterCount > 0 && ` (${filterCount})`}
      </button>
    </div>
    <div id="finance-filters" hidden={!filtersOpen}>
      {filtersOpen && <form className="finance-filters" onSubmit={event => {
        event.preventDefault();
        if (!validRange(draft.from, draft.to)) {
          setError('Confira o período, de até 370 dias.');
          return;
        }
        setQuery({ ...draft, q: draft.q.trim() });
        setPage(1);
        setError('');
        setFiltersOpen(false);
      }}>
        <div className="finance-filter-grid">
          <label>De<input type="date" required min="2000-01-01" max="2100-12-31" value={draft.from}
            onChange={event => patchDraft({ from: event.target.value })} /></label>
          <label>Até<input type="date" required min="2000-01-01" max="2100-12-31" value={draft.to}
            onChange={event => patchDraft({ to: event.target.value })} /></label>
          <label>Tipo<select value={draft.kind} onChange={event => patchDraft({ kind: event.target.value })}>
            <option value="">Entradas e saídas</option><option value="income">Entradas</option><option value="expense">Saídas</option>
          </select></label>
          <label>Categoria<select value={draft.category} onChange={event => patchDraft({ category: event.target.value })}>
            <option value="">Todas</option>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {tab === 'entries' && <>
            <label>Situação dos lançamentos<select value={draft.status} onChange={event => patchDraft({ status: event.target.value })}>
              <option value="">Todas</option><option value="open">Em aberto (inclui parciais)</option>
              <option value="pending">Pendentes sem baixa</option><option value="partial">Parciais</option>
              <option value="settled">Recebidas ou pagas</option><option value="cancelled">Canceladas</option>
            </select></label>
            <label>Período da lista<select value={draft.basis} onChange={event => patchDraft({ basis: event.target.value })}>
              <option value="due">Pelo vencimento</option><option value="cash">Pela data efetiva da baixa</option>
            </select></label>
          </>}
        </div>
        <label>Descrição<input type="search" maxLength={200} placeholder="Pesquisar descrição" value={draft.q}
          onChange={event => patchDraft({ q: event.target.value })} /></label>
        <ClientFilter business={business} value={draft.client_id} onChange={client_id => patchDraft({ client_id })} />
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="finance-filter-actions">
          <button type="reset" className="button button--secondary" onClick={event => {
            event.preventDefault();
            const initial = { ...monthRange(context.today), ...defaultFilters };
            setDraft(initial);
            setQuery(initial);
            setPage(1);
            setError('');
          }}>Limpar filtros</button>
          <button className="button button--primary">Aplicar filtros</button>
        </div>
      </form>}
    </div>

    {tab !== 'entries' && <LoadState {...summary} retry={summary.refresh} />}
    {tab === 'summary' && summary.data && <FinanceSummaryView summary={summary.data} />}
    {tab === 'summary' && <>
      {summary.data && <section className="finance-due">
        <h3>Contas atrasadas</h3>
        <p className="field-help">Até 10 contas com saldo, das mais antigas em diante.</p>
        <FinanceList entries={summary.data.upcoming.filter(entry => entry.due_date < context.today)}
          today={context.today} open={open} empty="Nenhuma conta atrasada." />
      </section>}
      <section className="finance-due">
        <h3>Próximos vencimentos</h3>
        <p className="field-help">Contas em aberto de hoje até {dateLabel(addDays(context.today, 29))}, mesmo fora do período do caixa.</p>
        <LoadState {...upcoming} retry={upcoming.refresh} />
        {upcoming.data && <>
          <FinanceList entries={upcoming.data.items.slice(0, 5)} today={context.today} open={open}
            empty="Nenhum vencimento nos próximos 30 dias." />
          {upcoming.data.total > 5 && <button className="text-link" onClick={() => {
            const next = { ...query, from: context.today, to: addDays(context.today, 29), status: 'open', basis: 'due' };
            setQuery(next);
            setDraft(next);
            setPage(1);
            switchTab('entries');
          }}>Ver todos os {upcoming.data.total} vencimentos</button>}
        </>}
      </section>
    </>}
    {tab === 'reports' && summary.data && <Reports summary={summary.data} />}
    {tab === 'entries' && <>
      <h3>Lançamentos e histórico</h3>
      <p className="field-help">{query.basis === 'due' ? 'Lista por data de vencimento.' : 'Lista pela data efetiva das baixas e dos estornos.'} Os valores de cada lançamento mostram o saldo atual.</p>
      <LoadState {...list} retry={list.refresh} />
      {list.data && <>
        <FinanceList entries={list.data.items} today={context.today} open={open} />
        {(page > 1 || list.data.total > list.data.page_size) && <Pages data={list.data} page={page} setPage={setPage} />}
      </>}
    </>}
    <p className="finance-private-note">Controle privado e manual. Nenhuma cobrança ou transferência é gerada.</p>
    {selected && <EntryDetail key={selected} business={business} id={selected} context={context}
      startSettlement={settleEntry === selected} onChanged={refresh} onClose={() => { setSettleEntry(undefined); open(); }} />}
    {!orderId && !selected && create === '1' && <Modal title="Novo lançamento" onClose={() => open()}>
      <EntryActions start={start} />
    </Modal>}
    {!orderId && !selected && kind && <EntryForm key={kind} business={business} context={context} kind={kind}
      onClose={() => { open(); refresh(); }} onSaved={saved} />}
    {orderId && !selected && <OrderFinance business={business} context={context} id={orderId}
      onClose={() => { open(); refresh(); }} onSaved={saved} onExisting={open} />}
  </>;
}

function EntryActions({ start }: { start: (kind: Kind) => void }) {
  return <div className="finance-entry-actions">
    <button className="button button--primary" onClick={() => start('income')}><Plus size={17} aria-hidden="true" />Registrar entrada</button>
    <button className="button button--secondary" onClick={() => start('expense')}><Plus size={17} aria-hidden="true" />Registrar saída</button>
  </div>;
}

function FinanceSummaryView({ summary }: { summary: FinanceSummary }) {
  return <section className="finance-kpis" aria-label="Indicadores financeiros">
    <section className="finance-cash">
      <h3>Caixa realizado no período</h3>
      <dl>
        <div><dt>Recebido</dt><dd>{money(summary.received_cents)}</dd></div>
        <div><dt>Pago</dt><dd>{money(summary.spent_cents)}</dd></div>
        <div><dt>Resultado realizado</dt><dd>{money(summary.result_cents)}</dd></div>
      </dl>
    </section>
    <section className="finance-open">
      <h3>Saldo em aberto</h3>
      <dl>
        <div><dt>A receber</dt><dd>{money(summary.receivable_cents)}</dd></div>
        <div><dt>A pagar</dt><dd>{money(summary.payable_cents)}</dd></div>
      </dl>
      <small>Todos os vencimentos</small>
    </section>
    <details className="finance-forecast">
      <summary>Previsões por vencimento no período</summary>
      <p>Entradas previstas <strong>{money(summary.expected_income_cents)}</strong> · Saídas previstas <strong>{money(summary.expected_expense_cents)}</strong></p>
      <small>Inclui valores já baixados. O caixa considera apenas baixas e estornos pela data efetiva.</small>
    </details>
  </section>;
}

function Reports({ summary }: { summary: FinanceSummary }) {
  return <>
    <h3>Evolução mensal</h3>
    <p className="field-help">Baixas e estornos aparecem no mês efetivo. Previsões aparecem no mês do vencimento.</p>
    <div className="finance-months">{summary.months.map(month => <article key={month.month}>
      <h4>{month.month.split('-').reverse().join('/')}</h4>
      <dl>
        <div><dt>Recebido</dt><dd>{money(month.received_cents)}</dd></div>
        <div><dt>Despesas pagas</dt><dd>{money(month.spent_cents)}</dd></div>
        <div><dt>Resultado realizado</dt><dd>{money(month.result_cents)}</dd></div>
        <div><dt>Receitas previstas</dt><dd>{money(month.expected_income_cents)}</dd></div>
        <div><dt>Despesas previstas</dt><dd>{money(month.expected_expense_cents)}</dd></div>
      </dl>
    </article>)}</div>
  </>;
}

function FinanceList({ entries, today, open, empty }: { entries: FinanceEntry[]; today: string; open: (id: string) => void; empty?: string }) {
  if (!entries.length) return empty ? <p className="finance-list-empty">{empty}</p> :
    <div className="crm-empty"><Wallet size={24} aria-hidden="true" /><h3>Nenhum lançamento encontrado</h3><p>Ajuste os filtros ou registre uma entrada ou saída.</p></div>;
  return <ul className="crm-record-list finance-list">
    {entries.map(entry => {
      const income = entry.kind === 'income';
      const overdue = entry.state === 'active' && entry.balance_cents > 0 && entry.due_date < today;
      return <li key={entry.id} className="finance-record">
        <header>
          <span className={`finance-icon ${income ? 'finance-icon--in' : ''}`}>
            {income ? <ArrowDownLeft size={17} aria-hidden="true" /> : <ArrowUpRight size={17} aria-hidden="true" />}
          </span>
          <div className="finance-record-name">
            <strong>{entry.description}</strong>
            <small>{income ? 'Entrada' : 'Saída'} · <time dateTime={entry.due_date}>{dateLabel(entry.due_date)}</time>{overdue ? ' · Em atraso' : ''}</small>
            {entry.client_name && <small>{entry.client_name}</small>}
          </div>
          <span className={`finance-status finance-status--${entry.status}`}>{statusLabel(entry)}</span>
        </header>
        <dl>
          <div><dt>Total</dt><dd>{money(entry.total_cents)}</dd></div>
          <div><dt>{income ? 'Recebido' : 'Pago'}</dt><dd>{money(entry.paid_cents)}</dd></div>
          <div><dt>Saldo pendente</dt><dd>{entry.state === 'cancelled' ? '—' : money(entry.balance_cents)}</dd></div>
        </dl>
        <button className="text-link finance-details-link" aria-label={`Ver detalhes de ${entry.description}`}
          onClick={() => open(entry.id)}>Ver detalhes</button>
      </li>;
    })}
  </ul>;
}

function ClientFilter({ business, value, onChange }: { business: string; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(!!value);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const read = useCrmRead<Page<Client>>(business, 'clients', { q: search, page_number: page, include_archived: true }, open);
  const selected = useCrmRead<ClientHistory>(business, 'client', { target_id: value }, open && !!value);
  const options = [...(read.data?.items ?? [])];
  if (selected.data && !options.some(client => client.id === value)) options.unshift(selected.data);
  return <details className="finance-client-filter" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Filtrar cliente (opcional)</summary>
    {open && <>
      <label>Pesquisar cliente no filtro<input maxLength={200} value={search} onChange={event => {
        setSearch(event.target.value);
        setPage(1);
      }} /></label>
      <LoadState {...read} retry={read.refresh} />
      <label>Cliente do filtro<select value={value} onChange={event => onChange(event.target.value)}>
        <option value="">Todos os clientes</option>{options.map(client => <option value={client.id} key={client.id}>{client.name}</option>)}
      </select></label>
      {read.data && read.data.total > read.data.page_size && <Pages data={read.data} page={page} setPage={setPage} />}
    </>}
  </details>;
}

function OrderFinance({ business, id, context, onClose, onSaved, onExisting }: {
  business: string; id: string; context: FinanceContext; onClose: () => void;
  onSaved: (entry: FinanceEntry, registerCash: boolean) => void; onExisting: (id: string) => void;
}) {
  const read = useFinanceRead<FinanceOrder>(business, 'order', { id });
  const order = read.data;
  if (order?.finance_entry_id) {
    const existing = order.finance_entry_id;
    return <div className="finance-order-existing" role="status">
      <p>Este serviço já possui um lançamento financeiro.</p>
      <button className="button button--secondary" onClick={() => onExisting(existing)}>Abrir lançamento existente</button>
      <button className="text-link" onClick={onClose}>Voltar</button>
    </div>;
  }
  if (order?.status === 'completed') return <EntryForm key={id} business={business} context={context}
    sourceOrder={order} onClose={onClose} onSaved={onSaved} />;
  return <div>
    <LoadState {...read} retry={read.refresh} />
    {order && <p role="alert">Somente serviços concluídos podem originar uma receita por este atalho.</p>}
    <button className="text-link" onClick={onClose}>Voltar ao financeiro</button>
  </div>;
}
