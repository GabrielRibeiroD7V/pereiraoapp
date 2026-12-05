import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus, SlidersHorizontal } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { LoadState, Pages } from '../shared';
import { useAgendaRead, useAgendaWrite } from './AgendaProvider';
import { AppointmentForm } from './AppointmentForm';
import { addDays, dayBoundary, daysBetween, localDateTime, modes, shiftReference, statusLabels, transitions, viewRange, when } from './model';
import type { AgendaContext, AgendaPage, Appointment, AppointmentStatus, Mode } from './model';
import './agenda.scss';

const viewModes: Mode[] = ['day', 'week', 'month', 'list'];
const weekDays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const statusAction = {
  in_progress: { label: 'Iniciar atendimento', confirm: 'Confirmar início', title: 'Iniciar este atendimento?' },
  completed: { label: 'Concluir atendimento', confirm: 'Confirmar conclusão', title: 'Concluir este atendimento?' },
  cancelled: { label: 'Cancelar atendimento', confirm: 'Confirmar cancelamento', title: 'Cancelar este atendimento?' },
} as const;

function calendarLabel(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' }).format(new Date(day + 'T12:00Z'));
}

export function AgendaSection({ business }: { business: string }) {
  const context = useAgendaRead<AgendaContext>(business, 'context');
  return <section className="crm-section agenda-section">
    <LoadState {...context} retry={context.refresh} />
    {context.data
      ? <AgendaWorkspace key={context.data.timezone} business={business} context={context.data} />
      : <h2>Agenda</h2>}
  </section>;
}

function AgendaWorkspace({ business, context }: { business: string; context: AgendaContext }) {
  const [params, setParams] = useSearchParams();
  const [reference, setReference] = useState('');
  const [mode, setMode] = useState<Mode>('day');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [page, setPage] = useState(1);
  const [listEnd, setListEnd] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const zone = context.timezone;
  const today = localDateTime(new Date(), zone).slice(0, 10);
  const date = reference || today;
  const selected = params.get('atendimento');
  const creating = params.get('novo') === '1';
  const clientFilter = creating ? null : params.get('cliente');
  const base = viewRange(date, mode);
  const range = { from: base.from, to: mode === 'list' && listEnd >= date ? addDays(listEnd, 1) : base.to };
  const read = useAgendaRead<AgendaPage>(business, 'list', {
    from: dayBoundary(range.from, zone), to: dayBoundary(range.to, zone),
    q: search, status, page, ...(clientFilter ? { client_id: clientFilter } : {}),
  });
  const showingToday = mode === 'day' && date === today && !search && !status && !clientFilter;
  const todayRead = useAgendaRead<AgendaPage>(business, 'list', {
    from: dayBoundary(today, zone), to: dayBoundary(addDays(today, 1), zone),
  }, !showingToday);
  const todayCount = (showingToday ? read : todayRead).data?.total;

  function changeDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01' || value > '2100-12-31') return;
    setReference(value);
    setListEnd('');
    setPage(1);
  }

  function changeMode(value: Mode) {
    setMode(value);
    setPage(1);
  }

  function resetToday() {
    setReference('');
    setListEnd('');
    changeMode('day');
  }

  function open(id?: string) {
    const next = new URLSearchParams(params);
    next.delete('novo');
    next.delete('atendimento');
    if (creating) {
      next.delete('cliente');
      next.delete('ordem');
    }
    if (id) next.set('atendimento', id);
    setParams(next);
  }

  function start() {
    const next = new URLSearchParams(params);
    next.delete('atendimento');
    next.set('novo', '1');
    setParams(next);
  }

  function refresh() {
    read.refresh();
    if (!showingToday) todayRead.refresh();
  }

  return <>
    <header className="crm-section-heading agenda-heading">
      <div><h2>Agenda</h2><p>{zone === 'America/Campo_Grande' ? 'Horário de Mato Grosso do Sul' : 'Horário do Paraná'}</p></div>
      <button className="button button--primary" onClick={start}><Plus size={17} aria-hidden="true" />Novo agendamento</button>
    </header>
    <div className="agenda-today">
      <CalendarDays size={19} aria-hidden="true" />
      <div><strong>Hoje · {calendarLabel(today, { day: '2-digit', month: 'long' })}</strong>
        <small>{todayCount === undefined ? 'Agenda de hoje' : todayCount === 0 ? 'Nenhum atendimento' :
          todayCount === 1 ? '1 atendimento' : `${todayCount} atendimentos`}</small>
      </div>
      {(!showingToday || page > 1) && <button className="text-link" onClick={() => {
        resetToday();
        setQ('');
        setSearch('');
        setStatus('');
        setDraftStatus('');
        if (clientFilter) {
          const next = new URLSearchParams(params);
          next.delete('cliente');
          setParams(next);
        }
      }}>Ver hoje</button>}
    </div>

    <div className="agenda-modes" role="group" aria-label="Visualização da agenda">
      {viewModes.map(value => <button type="button" key={value} aria-pressed={mode === value}
        onClick={() => changeMode(value)}>{modes[value]}</button>)}
    </div>
    <div className="agenda-toolbar">
      <div className="agenda-date-controls">
        <button className="button button--secondary" aria-label="Período anterior"
          onClick={() => changeDate(shiftReference(date, mode, -1))}><ChevronLeft size={17} aria-hidden="true" /></button>
        <label><span className="sr-only">Data de referência</span><input type="date" min="2000-01-01" max="2100-12-31"
          value={date} onChange={event => changeDate(event.target.value)} /></label>
        <button className="button button--secondary" aria-label="Próximo período"
          onClick={() => changeDate(shiftReference(date, mode, 1))}><ChevronRight size={17} aria-hidden="true" /></button>
      </div>
      <button className="button button--secondary" aria-expanded={filtersOpen} aria-controls="agenda-filters"
        onClick={() => setFiltersOpen(value => !value)}>
        <SlidersHorizontal size={16} aria-hidden="true" />Filtros{search || status ? ' ativos' : ''}
      </button>
    </div>
    <div hidden={!filtersOpen} id="agenda-filters">
      {filtersOpen && <form className="agenda-filters" onSubmit={event => {
        event.preventDefault();
        setSearch(q.trim());
        setStatus(draftStatus);
        setPage(1);
        setFiltersOpen(false);
      }}>
        <label>Pesquisar atendimentos<input type="search" maxLength={200} value={q}
          placeholder="Título, descrição ou cliente" onChange={event => setQ(event.target.value)} /></label>
        <label>Situação<select value={draftStatus} onChange={event => setDraftStatus(event.target.value)}>
          <option value="">Todas</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <div className="crm-actions">
          <button type="button" className="button button--secondary" onClick={() => {
            setQ(''); setSearch(''); setStatus(''); setDraftStatus(''); setPage(1); setFiltersOpen(false);
          }}>Limpar filtros</button>
          <button className="button button--primary">Pesquisar</button>
        </div>
      </form>}
    </div>
    {mode === 'list' && <label className="agenda-list-end">Listar até<input type="date" min={date}
      max={addDays(date, 365)} value={listEnd || addDays(date, 89)} onChange={event => {
        const value = event.target.value;
        if (value && (value < date || value > addDays(date, 365))) return;
        setListEnd(value);
        setPage(1);
      }} /></label>}
    {clientFilter && <p className="field-help">Histórico deste cliente. <button className="text-link" onClick={() => {
      const next = new URLSearchParams(params);
      next.delete('cliente');
      setParams(next);
      setPage(1);
    }}>Mostrar todos</button></p>}

    <LoadState {...read} retry={read.refresh} />
    {read.data && <>
      {mode === 'month' && <Calendar date={date} today={today} range={base} days={read.data.days} onDay={value => {
        changeDate(value);
        changeMode('day');
      }} />}
      <p className="field-help">{read.data.total} {read.data.total === 1 ? 'atendimento' : 'atendimentos'} no período
        {mode === 'week' || mode === 'list' ? ` · ${calendarLabel(range.from, { day: '2-digit', month: '2-digit' })} a ${calendarLabel(addDays(range.to, -1), { day: '2-digit', month: '2-digit' })}` : ''}.</p>
      {read.data.items.length === 0
        ? <div className="crm-empty"><CalendarDays size={24} aria-hidden="true" />
          <h3>Nenhum atendimento neste período</h3>
          <p>Escolha outra data ou agende um atendimento.</p>
        </div>
        : mode === 'week' ? <Week range={range} data={read.data} today={today} zone={zone} open={open} />
          : <AppointmentList items={read.data.items} zone={zone} open={open} />}
      {(page > 1 || read.data.total > read.data.page_size) && <Pages data={read.data} page={page} setPage={setPage} />}
    </>}
    {creating && <AppointmentForm business={business} context={context} date={date}
      clientId={params.get('cliente') ?? undefined} orderId={params.get('ordem') ?? undefined}
      onClose={() => open()} onSaved={appointment => { open(appointment.id); refresh(); }} />}
    {selected && !creating && <AppointmentDetail key={selected} business={business} id={selected} context={context}
      onChanged={refresh} onClose={() => open()} />}
  </>;
}

function Calendar({ date, today, range, days, onDay }: {
  date: string; today: string; range: { from: string; to: string }; days: Record<string, number>; onDay: (date: string) => void;
}) {
  const offset = (new Date(range.from + 'T12:00Z').getUTCDay() + 6) % 7;
  return <section className="agenda-calendar" aria-label="Calendário mensal">
    <h3>{calendarLabel(range.from, { month: 'long', year: 'numeric' })}</h3>
    <div className="agenda-month-grid">
      {weekDays.map(day => <span key={day} className="agenda-weekday">{day}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={`blank${index}`} />)}
      {daysBetween(range.from, range.to).map(day => <button type="button" key={day}
        aria-label={`${day}, ${days[day] ?? 0} atendimento(s)`} aria-current={day === today ? 'date' : undefined}
        className={day === date ? 'is-selected' : undefined} onClick={() => onDay(day)}>
        <b>{Number(day.slice(-2))}</b>{!!days[day] && <span className="agenda-day-count">{days[day]}</span>}
      </button>)}
    </div>
  </section>;
}

function Week({ range, data, today, zone, open }: {
  range: { from: string; to: string }; data: AgendaPage; today: string; zone: string; open: (id: string) => void;
}) {
  const appointments = new Map<string, Appointment[]>();
  for (const appointment of data.items) {
    const day = localDateTime(appointment.starts_at, zone).slice(0, 10);
    const lastDay = localDateTime(new Date(Date.parse(appointment.ends_at) - 1), zone).slice(0, 10);
    for (let key = day < range.from ? range.from : day; key <= lastDay && key < range.to; key = addDays(key, 1)) {
      const items = appointments.get(key) ?? [];
      items.push(appointment);
      appointments.set(key, items);
    }
  }
  return <div className="agenda-week">{daysBetween(range.from, range.to).map(day => <section key={day}>
    <h3>{calendarLabel(day, { weekday: 'short', day: '2-digit', month: '2-digit' })}{day === today && <small>Hoje</small>}</h3>
    {appointments.get(day)?.length
      ? <AppointmentList items={appointments.get(day)!} zone={zone} open={open} referenceDay={day} />
      : <p className="field-help">{data.days[day] ? 'Sem registros deste dia nesta página.' : 'Sem atendimentos.'}</p>}
  </section>)}</div>;
}

function AppointmentList({ items, zone, open, referenceDay }: {
  items: Appointment[]; zone: string; open: (id: string) => void; referenceDay?: string;
}) {
  return <ul className="crm-record-list agenda-list">{items.map(appointment => {
    const occupied = appointment.status === 'scheduled' || appointment.status === 'in_progress';
    const start = localDateTime(appointment.starts_at, zone);
    const end = localDateTime(appointment.ends_at, zone);
    return <li key={appointment.id}>
      <button className={`agenda-record${occupied ? ' agenda-record--occupied' : ''}`} onClick={() => open(appointment.id)}>
        <span className="agenda-record-time">
          <Clock3 size={15} aria-hidden="true" />
          <time dateTime={appointment.starts_at}>{start.slice(11)}</time>–<time dateTime={appointment.ends_at}>
            {start.slice(0, 10) === end.slice(0, 10) ? end.slice(11) : when(appointment.ends_at, zone)}
          </time>
          <small>{referenceDay && referenceDay !== start.slice(0, 10)
            ? 'Continuação' : calendarLabel(start.slice(0, 10), { day: '2-digit', month: '2-digit' })}</small>
        </span>
        <span className="agenda-record-name"><strong>{appointment.title}</strong>
          {appointment.client_name && <small>{appointment.client_name}</small>}
        </span>
        <span className={`crm-status agenda-state--${appointment.status}`}>{statusLabels[appointment.status]}</span>
      </button>
    </li>;
  })}</ul>;
}

function AppointmentDetail({ business, id, context, onChanged, onClose }: {
  business: string; id: string; context: AgendaContext; onChanged: () => void; onClose: () => void;
}) {
  const read = useAgendaRead<Appointment>(business, 'get', { id });
  const action = useAgendaWrite(business);
  const [edit, setEdit] = useState(false);
  const [next, setNext] = useState<keyof typeof statusAction | null>(null);
  const appointment = read.data;
  const zone = context.timezone;

  function changed() {
    read.refresh();
    onChanged();
  }

  if (edit && appointment) return <AppointmentForm business={business} context={context} appointment={appointment}
    date={localDateTime(appointment.starts_at, zone).slice(0, 10)} onClose={() => setEdit(false)}
    onSaved={() => { setEdit(false); changed(); }} />;

  if (appointment && next) return <Modal key={next} title={statusAction[next].title} locked={action.pending} onClose={() => setNext(null)}>
    <p>A situação será atualizada no histórico. A ordem de serviço permanece como está.</p>
    {action.error && <p role="alert" className="form-error">{action.error}</p>}
    <div className="crm-actions agenda-confirm">
      <button className="button button--secondary" disabled={action.pending} onClick={() => setNext(null)}>Voltar</button>
      <button className="button button--primary" disabled={action.pending} onClick={async () => {
        const result = await action.execute('status', id, appointment.version, { status: next });
        if (result?.saved) { setNext(null); changed(); }
      }}>{action.pending ? 'Confirmando…' : statusAction[next].confirm}</button>
    </div>
  </Modal>;

  return <Modal key="detail" title="Atendimento" onClose={onClose}>
    <LoadState {...read} retry={read.refresh} />
    {appointment && <>
      <div className="agenda-detail-heading">
        <h3>{appointment.title}</h3>
        <span className={`crm-status agenda-state--${appointment.status}`}>{statusLabels[appointment.status]}</span>
      </div>
      <dl className="crm-details agenda-detail-values">
        {appointment.client_name && <div><dt>Cliente</dt><dd>{appointment.client_name}</dd></div>}
        <div><dt>Início</dt><dd>{when(appointment.starts_at, zone)}</dd></div>
        <div><dt>Término</dt><dd>{when(appointment.ends_at, zone)}</dd></div>
        {appointment.description && <div><dt>Descrição</dt><dd>{appointment.description}</dd></div>}
        {appointment.notes && <div><dt>Observações privadas</dt><dd>{appointment.notes}</dd></div>}
        {appointment.order_id && <div><dt>Ordem vinculada</dt><dd>{appointment.order_title || 'Serviço vinculado'}</dd></div>}
      </dl>
      {appointment.outside_hours === true && <p className="agenda-notice">Horário fora do expediente configurado.</p>}
      <div className="crm-actions agenda-detail-actions">
        {appointment.status === 'scheduled' && <button className="button button--primary" onClick={() => setEdit(true)}>Editar ou reagendar</button>}
        {transitions[appointment.status].filter((status): status is Exclude<AppointmentStatus, 'scheduled'> => status !== 'scheduled')
          .map(status => <button key={status} className="button button--secondary"
            onClick={() => setNext(status)}>{statusAction[status].label}</button>)}
      </div>
      <section className="agenda-audit">
        <h3>Histórico do atendimento</h3>
        {appointment.history?.length
          ? <ol>{[...appointment.history].reverse().map(record => <li key={record.version}>
            <strong>{auditLabel(record.action)}</strong> <span>{when(record.created_at, zone)} · versão {record.version}</span>
          </li>)}</ol>
          : <p className="field-help">Nenhuma alteração registrada.</p>}
      </section>
    </>}
  </Modal>;
}

const auditLabel = (action: string) => ({
  appointment_create: 'Criado', appointment_edit: 'Editado', appointment_reschedule: 'Reagendado',
  appointment_in_progress: 'Iniciado', appointment_completed: 'Concluído', appointment_cancelled: 'Cancelado',
}[action] ?? 'Atualizado');

export function AppointmentHistory({ business, clientId, orderId, canCreate = true }: {
  business: string; clientId?: string; orderId?: string; canCreate?: boolean;
}) {
  const [page, setPage] = useState(1);
  const read = useAgendaRead<AgendaPage>(business, 'history', {
    ...(clientId ? { client_id: clientId } : {}), ...(orderId ? { order_id: orderId } : {}), page,
  });
  const base = `/conta/gestao/${business}/agenda`;
  const query = new URLSearchParams({ novo: '1', ...(clientId ? { cliente: clientId } : {}), ...(orderId ? { ordem: orderId } : {}) });
  return <section className="agenda-history">
    <header className="crm-section-heading"><h3>Atendimentos</h3>
      {canCreate && <Link className="text-link" to={`${base}?${query}`}>Agendar atendimento</Link>}
    </header>
    <LoadState {...read} retry={read.refresh} />
    {read.data && <>
      {read.data.items.length ? <ul className="crm-record-list">{read.data.items.map(appointment => <li key={appointment.id}>
        <Link className="crm-record" to={`${base}?atendimento=${appointment.id}`}>
          <span><strong>{appointment.title}</strong><small>{when(appointment.starts_at, read.data!.timezone)}</small></span>
          <span className={`crm-status agenda-state--${appointment.status}`}>{statusLabels[appointment.status]}</span>
        </Link>
      </li>)}</ul> : <p className="field-help">Nenhum atendimento vinculado.</p>}
      {(page > 1 || read.data.total > read.data.page_size) && <Pages data={read.data} page={page} setPage={setPage} />}
    </>}
  </section>;
}
