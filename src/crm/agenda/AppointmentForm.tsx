import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { ClientForm } from '../ClientForm';
import { useCrmRead } from '../hooks';
import type { Client, ClientHistory, Order, Page } from '../model';
import { FormDialog, LoadState, Pages } from '../shared';
import { useAgendaRead, useAgendaWrite } from './AgendaProvider';
import { localDateTime, outsideHours, toInstant, validateTime, when } from './model';
import type { AgendaContext, Appointment, Conflict } from './model';

type AppointmentFormProps = {
  business: string;
  context: AgendaContext;
  appointment?: Appointment;
  clientId?: string;
  orderId?: string;
  date: string;
  onClose: () => void;
  onSaved: (appointment: Appointment) => void;
};

export function AppointmentForm({ business, context, appointment, clientId, orderId, date, onClose, onSaved }: AppointmentFormProps) {
  const zone = context.timezone;
  const [id] = useState(() => appointment?.id ?? crypto.randomUUID());
  const [version] = useState(appointment?.version ?? 0);
  const initial = {
    client: appointment?.client_id ?? clientId ?? '',
    order: appointment?.order_id ?? orderId ?? '',
    title: appointment?.title ?? '',
    description: appointment?.description ?? '',
    notes: appointment?.notes ?? '',
    start: appointment ? localDateTime(appointment.starts_at, zone) : date + 'T09:00',
    end: appointment ? localDateTime(appointment.ends_at, zone) : date + 'T10:00',
  };
  const [draft, setDraft] = useState(initial);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [clientPage, setClientPage] = useState(1);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderQuery, setOrderQuery] = useState('');
  const [orderPage, setOrderPage] = useState(1);
  const [orderOpen, setOrderOpen] = useState(!!initial.order);
  const [newClient, setNewClient] = useState(false);
  const [validation, setValidation] = useState('');
  const [review, setReview] = useState<{ signature: string; token: string; conflicts: Conflict[] } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [endChanged, setEndChanged] = useState(!!appointment);

  const selectedOrder = useAgendaRead<Order>(business, 'order', { id: draft.order }, !!draft.order);
  const actualClient = draft.client || selectedOrder.data?.client_id || '';
  const clients = useCrmRead<Page<Client>>(business, 'clients', { q: search, page_number: clientPage });
  const chosen = useCrmRead<ClientHistory>(business, 'client', { target_id: actualClient }, !!actualClient);
  const orders = useCrmRead<Page<Order>>(business, 'orders', { q: orderQuery, page_number: orderPage }, orderOpen);
  const action = useAgendaWrite(business);
  const options: Pick<Client, 'id' | 'name' | 'archived_at'>[] = [...(clients.data?.items ?? [])];
  if (chosen.data && !options.some(client => client.id === actualClient)) options.unshift(chosen.data);
  if (appointment && !options.some(client => client.id === appointment.client_id)) {
    options.unshift({ id: appointment.client_id, name: appointment.client_name ?? 'Cliente do atendimento', archived_at: null });
  }
  if (selectedOrder.data && !options.some(client => client.id === selectedOrder.data!.client_id)) {
    options.unshift({ id: selectedOrder.data.client_id, name: selectedOrder.data.client_name ?? 'Cliente da ordem', archived_at: null });
  }
  const orderOptions = [...(orders.data?.items ?? [])];
  if (selectedOrder.data && !orderOptions.some(order => order.id === draft.order)) orderOptions.unshift(selectedOrder.data);

  const starts = toInstant(draft.start, zone);
  const ends = toInstant(draft.end, zone);
  const timeError = validateTime(draft.start, draft.end, zone);
  const outside = !timeError && starts && ends ? outsideHours(context.hours, starts, ends) : null;
  const payload = {
    client_id: actualClient, order_id: draft.order || null, title: draft.title.trim(),
    description: draft.description.trim(), notes: draft.notes.trim(), timezone: zone, starts_at: starts, ends_at: ends,
  };
  const signature = JSON.stringify(payload);
  const reviewed = review?.signature === signature ? review : null;

  function change(value: Partial<typeof draft>) {
    setDraft(current => ({ ...current, ...value }));
    setReview(null);
    setConfirmed(false);
    setValidation('');
  }

  function changeStart(start: string) {
    const instant = toInstant(start, zone);
    if (!endChanged && instant) {
      change({ start, end: localDateTime(new Date(Date.parse(instant) + 3600000), zone) });
    } else change({ start });
  }

  if (newClient) return <ClientForm business={business} onClose={() => setNewClient(false)} onSaved={client => {
    change({ client: client.id, order: '' });
    setNewClient(false);
    clients.refresh();
  }} />;

  return <FormDialog title={appointment ? 'Editar ou reagendar' : 'Novo agendamento'}
    dirty={JSON.stringify(draft) !== JSON.stringify(initial)} pending={action.pending} onClose={onClose}>
    <form className="crm-form agenda-form" onSubmit={async event => {
      event.preventDefault();
      const error = !actualClient ? 'Selecione um cliente.' : !draft.title.trim() ? 'Informe o título.' : timeError;
      setValidation(error);
      if (error) return;
      if (reviewed && !confirmed) { setValidation('Confirme explicitamente a sobreposição.'); return; }
      const result = await action.execute('save', id, version, {
        ...payload, ...(reviewed && confirmed ? { conflict_token: reviewed.token } : {}),
      });
      if (result?.saved) onSaved(result.appointment);
      else if (result) {
        setReview({ signature, token: result.conflict_token, conflicts: result.conflicts });
        setConfirmed(false);
      }
    }}>
      <fieldset disabled={action.pending}>
        <LoadState {...clients} retry={clients.refresh} />
        <label>Cliente<select required value={actualClient} onChange={event => change({ client: event.target.value, order: '' })}>
          <option value="">Selecione um cliente</option>
          {options.map(client => <option key={client.id} value={client.id}
            disabled={!!client.archived_at && client.id !== appointment?.client_id}>
            {client.name}{client.archived_at ? ' (arquivado)' : ''}
          </option>)}
        </select></label>
        <div className="crm-actions agenda-client-actions">
          <button type="button" className="text-link" onClick={() => setNewClient(true)}>
            <Plus size={16} aria-hidden="true" />Cadastrar novo cliente
          </button>
        </div>
        <details open={search || clients.data && clients.data.total > clients.data.page_size ? true : undefined}>
          <summary>Buscar mais clientes</summary>
          <div className="crm-search">
            <input aria-label="Pesquisar cliente" type="search" value={q} maxLength={200}
              onChange={event => setQ(event.target.value)} onKeyDown={event => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                setSearch(q.trim()); setClientPage(1);
              }} />
            <button type="button" className="button button--secondary" aria-label="Buscar cliente"
              onClick={() => { setSearch(q.trim()); setClientPage(1); }}><Search size={17} aria-hidden="true" /></button>
          </div>
          {clients.data && (clientPage > 1 || clients.data.total > clients.data.page_size) &&
            <Pages data={clients.data} page={clientPage} setPage={setClientPage} />}
        </details>
        <label>Título do atendimento<input required maxLength={160} value={draft.title}
          onChange={event => change({ title: event.target.value })} /></label>
        <div className="crm-form-grid agenda-form-times">
          <label>Início<input type="datetime-local" required min="2000-01-01T00:00" max="2100-12-31T23:59"
            value={draft.start} onChange={event => changeStart(event.target.value)} /></label>
          <label>Término<input type="datetime-local" required min="2000-01-01T00:00" max="2100-12-31T23:59"
            value={draft.end} onChange={event => { setEndChanged(true); change({ end: event.target.value }); }} /></label>
        </div>
        <p className="field-help">{zone === 'America/Campo_Grande' ? 'Horário de Mato Grosso do Sul' : 'Horário do Paraná'}</p>
        {timeError && <p className="field-help">{timeError}</p>}
        {outside === true && <p role="status" className="agenda-notice">
          Este horário está fora do expediente ou coincide com um intervalo. Você ainda pode agendar.
        </p>}
        <details open={orderOpen} onToggle={event => setOrderOpen(event.currentTarget.open)}>
          <summary>Vincular ordem de serviço (opcional)</summary>
          {orderOpen && <>
            <div className="crm-search">
              <input aria-label="Pesquisar ordens" value={orderSearch} maxLength={200}
                onChange={event => setOrderSearch(event.target.value)} onKeyDown={event => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  setOrderQuery(orderSearch.trim()); setOrderPage(1);
                }} />
              <button type="button" className="button button--secondary" aria-label="Buscar ordens"
                onClick={() => { setOrderQuery(orderSearch.trim()); setOrderPage(1); }}><Search size={17} aria-hidden="true" /></button>
            </div>
            <LoadState {...orders} retry={orders.refresh} />
            <label>Ordem de serviço<select value={draft.order} onChange={event => change({ order: event.target.value })}>
              <option value="">Sem ordem vinculada</option>
              {orderOptions.map(order => <option key={order.id} value={order.id}
                disabled={!!draft.client && order.client_id !== draft.client}>{order.title} · {order.client_name}</option>)}
            </select></label>
            {orders.data && (orderPage > 1 || orders.data.total > orders.data.page_size) &&
              <Pages data={orders.data} page={orderPage} setPage={setOrderPage} />}
          </>}
        </details>
        {!!draft.order && <LoadState {...selectedOrder} retry={selectedOrder.refresh} />}
        <details open={initial.description || initial.notes ? true : undefined}>
          <summary>Descrição e observações (opcional)</summary>
          <label>Descrição<textarea rows={2} maxLength={4000} value={draft.description}
            onChange={event => change({ description: event.target.value })} /></label>
          <label>Observações privadas<textarea rows={2} maxLength={4000} value={draft.notes}
            onChange={event => change({ notes: event.target.value })} /></label>
        </details>
        {reviewed && <section className="agenda-conflicts" aria-label="Conflitos de agenda">
          <h3>Há sobreposição de horários</h3>
          <ul>{reviewed.conflicts.map(conflict => <li key={conflict.id}>
            <strong>{conflict.title}</strong> · {when(conflict.starts_at, zone)}–{when(conflict.ends_at, zone)}
          </li>)}</ul>
          <label className="crm-check"><input type="checkbox" checked={confirmed}
            onChange={event => setConfirmed(event.target.checked)} />Revisei os horários e quero manter a sobreposição</label>
        </section>}
      </fieldset>
      {(validation || action.error) && <p role="alert" className="form-error">{validation || action.error}</p>}
      <button className="button button--primary"
        disabled={action.pending || !!reviewed && !confirmed || !!draft.order && (!selectedOrder.data || !!selectedOrder.error)}>
        {action.pending ? 'Salvando…' : reviewed ? 'Confirmar e salvar com sobreposição' : 'Salvar agendamento'}
      </button>
    </form>
  </FormDialog>;
}
