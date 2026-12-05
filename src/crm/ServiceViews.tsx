import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Plus, Search } from 'lucide-react';
import { usePublicQuery } from '../marketplace/usePublicQuery';
import { useOffers } from '../offers/OffersProvider';
import { useWorkRepository } from '../work/WorkProvider';
import { AppointmentHistory } from './agenda/AgendaSection';
import { EstimateForm } from './EstimateForm';
import { useCrmRead, useCrmWrite } from './hooks';
import { date, estimateLabels, estimateNext, estimateTotal, money, orderLabels, orderNext } from './model';
import type { Estimate, EstimateStatus, Order, OrderStatus, Page } from './model';
import { ConfirmCrmAction, LoadState, Pages } from './shared';

const estimateActions = {
  sent: { label: 'Registrar como enviado', title: 'Marcar este orçamento como enviado?', confirm: 'Confirmar envio' },
  approved: { label: 'Aprovar orçamento', title: 'Aprovar este orçamento?', confirm: 'Confirmar aprovação' },
  refused: { label: 'Recusar orçamento', title: 'Recusar este orçamento?', confirm: 'Confirmar recusa' },
  cancelled: { label: 'Cancelar orçamento', title: 'Cancelar este orçamento?', confirm: 'Confirmar cancelamento' },
  order: { label: 'Gerar serviço', title: 'Gerar ordem de serviço?', confirm: 'Confirmar criação' },
} as const;
type EstimateAction = keyof typeof estimateActions;

const orderActions = {
  in_progress: { label: 'Iniciar serviço', title: 'Iniciar este serviço?', confirm: 'Confirmar início' },
  completed: { label: 'Concluir serviço', title: 'Concluir este serviço?', confirm: 'Confirmar conclusão' },
  cancelled: { label: 'Cancelar serviço', title: 'Cancelar este serviço?', confirm: 'Confirmar cancelamento' },
} as const;
type OrderAction = keyof typeof orderActions;

export function ServicesSection({ business }: { business: string }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') === 'ordens' ? 'orders' : 'estimates';
  const estimate = params.get('orcamento');
  const order = params.get('ordem');
  const creating = params.get('novo') === '1';
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const base = `/conta/gestao/${business}/servicos`;
  const read = useCrmRead<Page<Estimate | Order>>(business, tab, { q: search, page_number: page }, !estimate && !order);
  function open(key?: 'ordem' | 'orcamento' | 'novo', value?: string) {
    const next = new URLSearchParams(params);
    for (const name of ['orcamento', 'ordem', 'novo', 'cliente']) next.delete(name);
    if (key && value) next.set(key, value);
    if (key === 'ordem') next.set('aba', 'ordens');
    setParams(next);
  }
  function selectTab(value: 'estimates' | 'orders') {
    setQ('');
    setSearch('');
    setPage(1);
    setParams(value === 'orders' ? { aba: 'ordens' } : {});
  }

  if (estimate) return <EstimateDetail key={estimate} business={business} id={estimate}
    onBack={() => { open(); read.refresh(); }} onOrder={id => open('ordem', id)} />;
  if (order) return <OrderDetail key={order} business={business} id={order}
    onBack={() => { open(); read.refresh(); }} />;

  return <section className="crm-section crm-operation">
    <header className="crm-section-heading">
      <h2>Serviços e orçamentos</h2>
      <button className="button button--primary" onClick={() => open('novo', '1')}>
        <Plus size={17} aria-hidden="true" />Novo orçamento
      </button>
    </header>
    <div className="crm-subtabs crm-operational-tabs" role="group" aria-label="Tipo de registro">
      <button aria-pressed={tab === 'estimates'} onClick={() => selectTab('estimates')}>Orçamentos</button>
      <button aria-pressed={tab === 'orders'} onClick={() => selectTab('orders')}>Ordens de serviço</button>
    </div>
    <form className="crm-search" onSubmit={event => {
      event.preventDefault();
      setPage(1);
      setSearch(q.trim());
    }}>
      <label className="sr-only" htmlFor="crm-services-search">Pesquisar serviços ou orçamentos</label>
      <input id="crm-services-search" type="search" maxLength={200} placeholder="Título ou cliente" value={q}
        onChange={event => { setQ(event.target.value); if (!event.target.value) { setSearch(''); setPage(1); } }} />
      <button className="button button--secondary" aria-label="Pesquisar serviços"><Search size={18} aria-hidden="true" /></button>
    </form>
    <LoadState {...read} retry={read.refresh} />
    {read.data && <>
      {read.data.items.length ? <ul className="crm-record-list">
        {read.data.items.map(item => <li key={item.id}>
          {tab === 'estimates' ? <Link className="crm-record" to={`${base}?orcamento=${item.id}`}>
            <span className="crm-record-icon"><ClipboardList size={18} aria-hidden="true" /></span>
            <span><strong>{item.title}</strong><small>{item.client_name} · {date(item.created_at)}</small></span>
            <span><b>{money(item.total_cents)}</b>
              <small className={`crm-status crm-status--${item.status}`}>{estimateLabels[item.status as EstimateStatus]}</small>
            </span>
          </Link> : <OrderCard business={business} order={item as Order} onChanged={read.refresh} />}
        </li>)}
      </ul> : <div className="crm-empty">
        <ClipboardList size={24} aria-hidden="true" />
        <h3>{search ? 'Nenhum registro encontrado' : tab === 'estimates' ? 'Nenhum orçamento' : 'Nenhuma ordem de serviço'}</h3>
        <p>{tab === 'orders' ? 'Gere uma ordem a partir de um orçamento aprovado.' : 'Escolha um cliente e prepare os itens.'}</p>
      </div>}
      {(page > 1 || read.data.total > read.data.page_size) && <Pages data={read.data} page={page} setPage={setPage} />}
    </>}
    {tab === 'orders' && <ServiceCatalog business={business} />}
    {creating && <EstimateForm business={business} clientId={params.get('cliente') ?? undefined}
      onClose={() => open()} onSaved={saved => { open('orcamento', saved.id); read.refresh(); }} />}
  </section>;
}

function ServiceCatalog({ business }: { business: string }) {
  const [open, setOpen] = useState(false);
  return <details className="crm-operational-details" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Serviços cadastrados no catálogo</summary>
    {open && <CatalogContents business={business} />}
  </details>;
}

function CatalogContents({ business }: { business: string }) {
  const offers = useOffers(true);
  const work = useWorkRepository();
  const loadCatalog = useCallback(async () => {
    const [entries, legacy] = await Promise.all([offers?.list(business, true) ?? [], work?.list(business) ?? null]);
    return [
      ...entries.filter(offer => offer.kind === 'service').map(offer => ({ ...offer, key: 'offer:' + offer.id })),
      ...(legacy?.services ?? []).map(service => ({ ...service, key: 'service:' + service.id })),
    ].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [business, offers, work]);
  const catalog = usePublicQuery('crm-service-catalog:' + business, loadCatalog);
  return <>
    <LoadState loading={catalog.loading} error={catalog.error ? 'Não foi possível carregar os serviços cadastrados.' : undefined} retry={catalog.retry} />
    {catalog.data && (catalog.data.length ? <ul className="crm-record-list">
      {catalog.data.map(item => <li key={item.key} className="crm-record">
        <span><strong>{item.name}</strong>{item.description && <small>{item.description}</small>}</span>
        <span>{item.price_amount_cents === null ? 'Sob orçamento' : money(item.price_amount_cents)}
          {!item.active && <small>Oculto no perfil</small>}
        </span>
      </li>)}
    </ul> : <p>Nenhum serviço cadastrado.</p>)}
  </>;
}

function EstimateDetail({ business, id, onBack, onOrder }: {
  business: string; id: string; onBack: () => void; onOrder: (id: string) => void;
}) {
  const read = useCrmRead<Estimate>(business, 'estimate', { target_id: id });
  const action = useCrmWrite(business);
  const [edit, setEdit] = useState(false);
  const [next, setNext] = useState<EstimateAction | null>(null);
  const [orderId] = useState(() => crypto.randomUUID());
  const [notice, setNotice] = useState('');
  const estimate = read.data;
  const clients = `/conta/gestao/${business}/clientes`;

  return <section className="crm-section crm-operation">
    <button className="text-link crm-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Voltar aos serviços</button>
    <LoadState {...read} retry={read.refresh} />
    {notice && <p role="status" className="form-notice">{notice}</p>}
    {estimate && <>
      <header className="crm-section-heading">
        <div className="crm-operational-name">
          <span className="crm-eyebrow">Orçamento · {date(estimate.created_at)}</span>
          <h2>{estimate.title}</h2>
          <Link className="text-link crm-client-reference" to={`${clients}?cliente=${estimate.client_id}`}>{estimate.client_name || 'Ver cliente'}</Link>
        </div>
        <span className={`crm-status crm-status--${estimate.status}`}>{estimateLabels[estimate.status]}</span>
      </header>
      {estimate.description && <p className="crm-long-text">{estimate.description}</p>}
      <ul className="crm-record-list">{estimate.items?.map((item, index) => <li className="crm-quote-line" key={item.id ?? index}>
        <span><strong>{item.description}</strong><small>{item.quantity.toLocaleString('pt-BR')} × {money(item.unit_cents)}</small></span>
        <b>{money(item.total_cents ?? estimateTotal([item]))}</b>
      </li>)}</ul>
      <div className="crm-total"><span>Total</span><strong>{money(estimate.total_cents)}</strong></div>
      <div className="crm-actions crm-operational-actions">
        {estimate.status === 'draft' && <button className="button button--secondary" onClick={() => setEdit(true)}>Editar orçamento</button>}
        {estimate.status === 'approved' && !estimate.order_id &&
          <button className="button button--primary" onClick={() => setNext('order')}>Gerar serviço</button>}
        {estimateTransitions(estimate).map(status =>
          <button className={`button button--${status === 'cancelled' || status === 'refused' ? 'secondary' : 'primary'}`}
            key={status} onClick={() => setNext(status)}>{estimateActions[status].label}</button>)}
        {estimate.order_id && <Link className="button button--primary"
          to={`?aba=ordens&ordem=${estimate.order_id}`}>Ver ordem de serviço</Link>}
      </div>
      {edit && <EstimateForm business={business} estimate={estimate} onClose={() => setEdit(false)} onSaved={() => {
        setEdit(false);
        read.refresh();
      }} />}
      {next && <ConfirmCrmAction title={estimateActions[next].title} label={estimateActions[next].confirm}
        description={next === 'order'
          ? 'A ordem terá o cliente, a descrição e os valores deste orçamento aprovado.'
          : next === 'sent' ? 'Atualiza a situação interna do orçamento. O envio ao cliente é feito por você.'
            : 'Esta ação atualiza a situação do orçamento no histórico do negócio.'}
        pending={action.pending} error={action.error} onBack={() => setNext(null)} onConfirm={async () => {
          if (next === 'order') {
            const created = await action.execute<Order>('order_create', orderId, estimate.version, { estimate_id: estimate.id });
            if (created) onOrder(created.id);
          } else if (await action.execute('estimate_status', estimate.id, estimate.version, { status: next })) {
            setNext(null);
            setNotice('Situação atualizada.');
            read.refresh();
          }
        }} />}
    </>}
  </section>;
}

function estimateTransitions(estimate: Estimate) {
  return estimateNext[estimate.status].filter((status): status is Exclude<EstimateAction, 'order'> =>
    status !== 'draft' && !(status === 'cancelled' && estimate.order_id));
}

function OrderDetail({ business, id, onBack }: { business: string; id: string; onBack: () => void }) {
  const read = useCrmRead<Order>(business, 'order', { target_id: id });
  return <section className="crm-section crm-operation">
    <button className="text-link crm-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Voltar às ordens</button>
    <LoadState {...read} retry={read.refresh} />
    {read.data && <OrderCard business={business} order={read.data} onChanged={read.refresh} detail />}
  </section>;
}

function OrderCard({ business, order, onChanged, detail = false }: {
  business: string; order: Order; onChanged: () => void; detail?: boolean;
}) {
  const action = useCrmWrite(business);
  const [next, setNext] = useState<OrderAction | null>(null);
  const [showAgenda, setShowAgenda] = useState(false);
  const customer = `/conta/gestao/${business}/clientes?cliente=${order.client_id}`;
  const base = `/conta/gestao/${business}/servicos`;
  const transitions = orderNext[order.status].filter((status): status is Exclude<OrderStatus, 'planned'> => status !== 'planned');

  return <article className="crm-operational-card crm-operational-order">
    <header className="crm-operational-heading">
      <span className="crm-record-icon"><ClipboardList size={18} aria-hidden="true" /></span>
      <div className="crm-operational-name">
        {detail ? <h2>{order.title}</h2> : <Link className="crm-operational-title"
          to={`${base}?aba=ordens&ordem=${order.id}`}>{order.title}</Link>}
        <Link className="text-link crm-client-reference" to={customer}>{order.client_name || 'Ver cliente'}</Link>
      </div>
      <div className="crm-operational-value">
        <strong>{money(order.total_cents)}</strong>
        <span className={`crm-status crm-status--${order.status}`}>{orderLabels[order.status]}</span>
      </div>
    </header>
    {detail && order.description && <p className="crm-long-text">{order.description}</p>}
    <div className="crm-actions crm-operational-actions">
      {transitions.map(status => <button className={`button button--${status === 'cancelled' ? 'secondary' : 'primary'}`}
        key={status} onClick={() => setNext(status)}>{orderActions[status].label}</button>)}
      <Link className="text-link" to={`${base}?aba=ordens&orcamento=${order.estimate_id}`}>Ver orçamento</Link>
      {order.status === 'completed' && <Link className="text-link" to={`/conta/gestao/${business}/financeiro?ordem=${order.id}`}>
        Registrar recebimento no Financeiro
      </Link>}
    </div>
    {detail ? <AppointmentHistory business={business} clientId={order.client_id} orderId={order.id} />
      : <details className="crm-operational-details" onToggle={event => setShowAgenda(event.currentTarget.open)}>
        <summary>Atendimentos deste serviço</summary>
        {showAgenda && <AppointmentHistory business={business} clientId={order.client_id} orderId={order.id} />}
      </details>}
    {next && <ConfirmCrmAction title={orderActions[next].title} label={orderActions[next].confirm}
      description={next === 'completed' ? 'A conclusão fica no histórico. O recebimento pode ser registrado no Financeiro.'
        : 'A situação será atualizada no histórico da ordem.'}
      pending={action.pending} error={action.error} onBack={() => setNext(null)} onConfirm={async () => {
        if (await action.execute('order_status', order.id, order.version, { status: next })) {
          setNext(null);
          onChanged();
        }
      }} />}
  </article>;
}
