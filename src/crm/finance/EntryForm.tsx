import { useState } from 'react';
import { useCrmRead } from '../hooks';
import { moneyInput } from '../model';
import type { Client, ClientHistory, Order, Page } from '../model';
import { FormDialog, LoadState, Pages } from '../shared';
import { useFinanceRead, useFinanceWrite } from './FinanceProvider';
import { categories, financeMoney, parseMoney, validDate } from './model';
import type { FinanceContext, FinanceEntry, FinanceOrder, Kind } from './model';

type EntryFormProps = {
  business: string;
  context: FinanceContext;
  kind?: Kind;
  entry?: FinanceEntry;
  sourceOrder?: FinanceOrder;
  onClose: () => void;
  onSaved: (entry: FinanceEntry, registerCash: boolean) => void;
};

export function EntryForm({ business, context, kind: initialKind = 'income', entry, sourceOrder, onClose, onSaved }: EntryFormProps) {
  const kind = entry?.kind ?? initialKind;
  const income = kind === 'income';
  const [id] = useState(() => entry?.id ?? crypto.randomUUID());
  const initial = {
    description: entry?.description ?? sourceOrder?.title ?? '',
    category: entry?.category ?? 'other',
    client: entry?.client_id ?? sourceOrder?.client_id ?? '',
    order: entry?.order_id ?? sourceOrder?.id ?? '',
    amount: entry ? moneyInput(entry.total_cents) : sourceOrder ? moneyInput(sourceOrder.total_cents) : '',
    due: entry?.due_date ?? context.today,
    notes: entry?.notes ?? '',
    registerCash: false,
  };
  const [draft, setDraft] = useState(initial);
  const [linksOpen, setLinksOpen] = useState(Boolean(initial.client || initial.order));
  const [search, setSearch] = useState('');
  const [clientPage, setClientPage] = useState(1);
  const [orderPage, setOrderPage] = useState(1);
  const [error, setError] = useState('');
  const clients = useCrmRead<Page<Client>>(business, 'clients', { q: search, page_number: clientPage }, income && linksOpen);
  const chosen = useCrmRead<ClientHistory>(business, 'client', { target_id: draft.client }, income && linksOpen && !!draft.client);
  const orders = useCrmRead<Page<Order>>(business, 'orders', { page_number: orderPage }, income && linksOpen);
  const selected = useFinanceRead<FinanceOrder>(business, 'order', { id: draft.order }, !!draft.order && !sourceOrder);
  const action = useFinanceWrite(business);
  const known = sourceOrder ?? selected.data;
  const actualClient = draft.client || known?.client_id || '';
  const options = [...(clients.data?.items ?? [])];
  if (chosen.data && !options.some(c => c.id === draft.client)) options.unshift(chosen.data);
  if (known && !options.some(c => c.id === known.client_id)) {
    options.unshift({ id: known.client_id, name: known.client_name ?? 'Cliente do serviço' } as Client);
  }
  if (entry?.client_id && !options.some(c => c.id === entry.client_id)) {
    options.unshift({ id: entry.client_id, name: entry.client_name ?? 'Cliente vinculado' } as Client);
  }
  const orderOptions = (orders.data?.items ?? []).filter(o => o.status === 'completed');
  if (known && !orderOptions.some(o => o.id === known.id)) orderOptions.unshift(known);
  const title = entry ? 'Editar lançamento' : income ? 'Registrar entrada' : 'Registrar saída';
  const update = (value: Partial<typeof draft>) => setDraft(current => ({ ...current, ...value }));

  return <FormDialog title={title} dirty={JSON.stringify(initial) !== JSON.stringify(draft) || action.uncertain}
    pending={action.pending} onClose={onClose}>
    <form className="crm-form finance-form" onSubmit={async event => {
      event.preventDefault();
      const cents = parseMoney(draft.amount);
      const validation = !draft.description.trim() ? 'Informe a descrição.' : !cents ? 'Confira o valor em reais.' : !validDate(draft.due) ? 'Confira o vencimento.' : '';
      setError(validation);
      if (validation) return;
      const saved = await action.execute('save', id, entry?.version ?? 0, {
        kind, description: draft.description.trim(), category: income ? null : draft.category,
        client_id: income ? actualClient || null : null, order_id: income ? draft.order || null : null,
        total_cents: cents, due_date: draft.due, notes: draft.notes.trim(),
      });
      if (saved) onSaved(saved, draft.registerCash);
    }}>
      <fieldset disabled={action.pending || action.uncertain}>
        <p className="finance-form-kind">{income ? 'Receita' : 'Despesa'}</p>
        <label>Descrição<input required maxLength={200} value={draft.description}
          onChange={event => update({ description: event.target.value })} /></label>
        <div className="crm-form-grid">
          <label>Valor (R$)<input required inputMode="decimal" placeholder="150,00" value={draft.amount}
            onChange={event => update({ amount: event.target.value })} /></label>
          <label>Vencimento<input required type="date" min="2000-01-01" max="2100-12-31" value={draft.due}
            onChange={event => update({ due: event.target.value })} /></label>
        </div>
        {!income && <label>Categoria<select value={draft.category}
          onChange={event => update({ category: event.target.value as keyof typeof categories })}>
          {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        {!entry && <label>Situação financeira<select value={draft.registerCash ? 'realized' : 'pending'}
          onChange={event => update({ registerCash: event.target.value === 'realized' })}>
          <option value="pending">Pendente</option>
          <option value="realized">{income ? 'Já recebi' : 'Já paguei'}</option>
        </select></label>}
        <p className="field-help">{draft.registerCash
          ? 'Na próxima tela, confirme o valor e a data da baixa. Até lá, o lançamento fica pendente.'
          : 'O valor fica pendente até você registrar uma baixa.'}</p>
        {income && <details open={linksOpen} onToggle={event => setLinksOpen(event.currentTarget.open)}>
          <summary>Vincular cliente ou serviço (opcional)</summary>
          {linksOpen && <>
            <label>Pesquisar cliente<input maxLength={200} value={search} onChange={event => {
              setSearch(event.target.value);
              setClientPage(1);
            }} /></label>
            <LoadState {...clients} retry={clients.refresh} />
            <label>Cliente<select value={actualClient} disabled={!!sourceOrder}
              onChange={event => update({ client: event.target.value, order: '' })}>
              <option value="">Sem cliente vinculado</option>
              {options.map(c => <option key={c.id} value={c.id}>{c.name}{c.archived_at ? ' (arquivado)' : ''}</option>)}
            </select></label>
            {clients.data && clients.data.total > clients.data.page_size && <Pages data={clients.data} page={clientPage} setPage={setClientPage} />}
            <LoadState {...orders} retry={orders.refresh} />
            <LoadState {...selected} retry={selected.refresh} />
            <label>Ordem de serviço concluída<select value={draft.order} disabled={!!sourceOrder}
              onChange={event => update({ order: event.target.value })}>
              <option value="">Sem serviço vinculado</option>
              {orderOptions.map(o => <option key={o.id} value={o.id} disabled={!!draft.client && o.client_id !== draft.client}>
                {o.title} · {financeMoney(o.total_cents)}
              </option>)}
            </select></label>
            {orders.data && orders.data.total > orders.data.page_size && <Pages data={orders.data} page={orderPage} setPage={setOrderPage} />}
          </>}
        </details>}
        <details open={initial.notes ? true : undefined}>
          <summary>Observações (opcional)</summary>
          <label>Observações<textarea rows={2} maxLength={4000} value={draft.notes}
            onChange={event => update({ notes: event.target.value })} /></label>
        </details>
      </fieldset>
      {(error || action.error) && <p role="alert" className="form-error">{error || action.error}</p>}
      <button className="button button--primary"
        disabled={action.pending || (!action.uncertain && !!draft.order && !known)}>
        {action.pending ? 'Salvando…' : action.uncertain ? 'Tentar confirmar novamente' : draft.registerCash ? 'Salvar e ir para a baixa' : entry ? 'Salvar alterações' : 'Salvar previsão'}
      </button>
    </form>
  </FormDialog>;
}
