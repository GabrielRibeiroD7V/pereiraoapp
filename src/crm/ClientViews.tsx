import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, ArrowLeft, ClipboardList, Mail, MessageCircle, Phone, Plus, Search, UserRound } from 'lucide-react';
import { whatsappLink } from '../marketplace/validation';
import { AppointmentHistory } from './agenda/AgendaSection';
import { ClientForm } from './ClientForm';
import { useCrmRead, useCrmWrite } from './hooks';
import { date, estimateLabels, money, orderLabels } from './model';
import type { Client, ClientHistory, Page } from './model';
import { ConfirmCrmAction, LoadState, Pages } from './shared';

const clientViews = { active: 'Ativos', archived: 'Arquivados', all: 'Todos' } as const;

export function ClientsSection({ business }: { business: string }) {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<keyof typeof clientViews>('active');
  const [page, setPage] = useState(1);
  const [params, setParams] = useSearchParams();
  const create = params.get('novo') === '1';
  const selected = params.get('cliente');
  const read = useCrmRead<Page<Client>>(business, view === 'archived' ? 'clients_archived' : 'clients',
    { q: search, include_archived: view === 'all', page_number: page }, !selected);
  const base = `/conta/gestao/${business}`;

  function setRoute(key?: 'novo' | 'cliente', value?: string) {
    setParams(current => {
      const next = new URLSearchParams(current);
      next.delete('novo');
      next.delete('cliente');
      if (key && value) next.set(key, value);
      return next;
    });
  }

  if (selected) return <ClientDetail key={selected} business={business} id={selected} onBack={() => {
    setRoute();
    read.refresh();
  }} />;

  return <section className="crm-section crm-operation">
    <header className="crm-section-heading">
      <h2>Clientes</h2>
      <button className="button button--primary" onClick={() => setRoute('novo', '1')}>
        <Plus size={17} aria-hidden="true" />Novo cliente
      </button>
    </header>
    <form className="crm-search" onSubmit={event => {
      event.preventDefault();
      setSearch(q.trim());
      setPage(1);
    }}>
      <label className="sr-only" htmlFor="crm-client-search">Pesquisar clientes por nome ou contato</label>
      <input id="crm-client-search" type="search" placeholder="Nome, telefone ou e-mail" maxLength={200}
        value={q} onChange={event => { setQ(event.target.value); if (!event.target.value) { setSearch(''); setPage(1); } }} />
      <button className="button button--secondary" aria-label="Pesquisar clientes"><Search size={18} aria-hidden="true" /></button>
    </form>
    <div className="crm-subtabs crm-operational-tabs" role="group" aria-label="Situação do cliente">
      {(Object.keys(clientViews) as (keyof typeof clientViews)[]).map(value =>
        <button key={value} aria-pressed={view === value} onClick={() => { setView(value); setPage(1); }}>
          {clientViews[value]}
        </button>)}
    </div>
    <LoadState {...read} retry={read.refresh} />
    {read.data && <>
      {read.data.items.length ? <ul className="crm-record-list">
        {read.data.items.map(client => <li key={client.id} className="crm-operational-card">
          <div className="crm-operational-heading">
            <span className="crm-record-icon"><UserRound size={18} aria-hidden="true" /></span>
            <div className="crm-operational-name">
              <Link className="crm-operational-title" to={`${base}/clientes?cliente=${client.id}`}>{client.name}</Link>
              <ClientContacts client={client} />
            </div>
            <ClientStatus client={client} />
          </div>
          <div className="crm-actions crm-operational-actions">
            <Link className="text-link" to={`${base}/clientes?cliente=${client.id}`} aria-label={`Histórico de ${client.name}`}>Histórico</Link>
            <ClientActions client={client} onChanged={archived => {
              if (archived !== undefined && view !== 'all' && read.data?.items.length === 1 && page > 1) setPage(page - 1);
              read.refresh();
            }} />
          </div>
        </li>)}
      </ul> : <div className="crm-empty">
        <UserRound size={24} aria-hidden="true" />
        <h3>{view === 'archived' ? 'Nenhum cliente arquivado' : 'Nenhum cliente encontrado'}</h3>
        <p>{search ? 'Tente outro nome ou contato.' : view === 'archived' ? 'Clientes arquivados podem ser restaurados aqui.' : 'Cadastre um cliente para começar.'}</p>
      </div>}
      {(page > 1 || read.data.total > read.data.page_size) && <Pages data={read.data} page={page} setPage={setPage} />}
    </>}
    {create && <ClientForm business={business} onClose={() => setRoute()} onSaved={client => {
      read.refresh();
      setRoute('cliente', client.id);
    }} />}
  </section>;
}

function ClientStatus({ client }: { client: Client }) {
  return <span className={`crm-status ${client.archived_at ? 'crm-status--muted' : 'crm-status--approved'}`}>
    {client.archived_at ? 'Arquivado' : 'Ativo'}
  </span>;
}

function ClientContacts({ client }: { client: Client }) {
  const whatsapp = whatsappLink(client.whatsapp, '')?.split('?')[0];
  if (!client.phone && !whatsapp && !client.email) return <small className="crm-contact-empty">Sem contato informado</small>;
  return <div className="crm-contact-links">
    {client.phone && <a href={`tel:+${client.phone.length <= 11 ? '55' : ''}${client.phone}`}>
      <Phone size={15} aria-hidden="true" />{client.phone}
    </a>}
    {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer">
      <MessageCircle size={15} aria-hidden="true" />WhatsApp
    </a>}
    {client.email && <a href={`mailto:${encodeURIComponent(client.email)}`}>
      <Mail size={15} aria-hidden="true" />E-mail
    </a>}
  </div>;
}

function ClientActions({ client, onChanged }: { client: Client; onChanged: (archived?: boolean) => void }) {
  const action = useCrmWrite(client.business_id);
  const [edit, setEdit] = useState(false);
  const [archive, setArchive] = useState(false);
  const archived = !!client.archived_at;

  return <>
    <button className="text-link" onClick={() => setEdit(true)}>Editar cliente</button>
    <button className="text-link" onClick={() => setArchive(true)}>
      <Archive size={15} aria-hidden="true" />{archived ? 'Restaurar cliente' : 'Arquivar cliente'}
    </button>
    {edit && <ClientForm client={client} business={client.business_id} onClose={() => setEdit(false)} onSaved={() => {
      setEdit(false);
      onChanged();
    }} />}
    {archive && <ConfirmCrmAction title={archived ? 'Restaurar este cliente?' : 'Arquivar este cliente?'}
      description={archived ? 'O cliente voltará a aparecer para novos orçamentos.' : 'O cliente sai da seleção de novos orçamentos. O histórico e os serviços ficam disponíveis.'}
      label={archived ? 'Confirmar restauração' : 'Confirmar arquivamento'} pending={action.pending}
      error={action.error} onBack={() => setArchive(false)} onConfirm={async () => {
        if (await action.execute('client_archive', client.id, client.version, { archived: !archived })) {
          setArchive(false);
          onChanged(!archived);
        }
      }} />}
  </>;
}

function ClientDetail({ business, id, onBack }: { business: string; id: string; onBack: () => void }) {
  const read = useCrmRead<ClientHistory>(business, 'client', { target_id: id });
  const client = read.data;
  const services = `/conta/gestao/${business}/servicos`;
  return <section className="crm-section crm-operation">
    <button className="text-link crm-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Voltar aos clientes</button>
    <LoadState {...read} retry={read.refresh} />
    {client && <>
      <header className="crm-section-heading">
        <div className="crm-operational-name">
          <h2>{client.name}</h2>
          <span className="crm-eyebrow">Cliente desde {date(client.created_at)}</span>
        </div>
        <ClientStatus client={client} />
      </header>
      <ClientContacts client={client} />
      <div className="crm-actions crm-operational-actions">
        <ClientActions client={client} onChanged={read.refresh} />
        {!client.archived_at && <Link className="button button--primary" to={`${services}?novo=1&cliente=${client.id}`}>
          <Plus size={16} aria-hidden="true" />Criar orçamento
        </Link>}
      </div>
      <dl className="crm-details">
        {([['WhatsApp', client.whatsapp], ['E-mail', client.email], ['Endereço', client.address],
          ['Observações internas', client.notes]] as const)
          .filter(([, value]) => !!value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <h3>Histórico do cliente</h3>
      {!client.estimates.length && !client.orders.length
        ? <div className="crm-empty"><ClipboardList size={24} aria-hidden="true" /><p>Nenhum orçamento ou serviço vinculado.</p></div>
        : <ul className="crm-record-list">
          {client.estimates.map(estimate => <li key={estimate.id}>
            <Link className="crm-record" to={`${services}?orcamento=${estimate.id}`}>
              <span><strong>{estimate.title}</strong><small>Orçamento · {estimateLabels[estimate.status]} · {date(estimate.created_at)}</small></span>
              <b>{money(estimate.total_cents)}</b>
            </Link>
          </li>)}
          {client.orders.map(order => <li key={order.id}>
            <Link className="crm-record" to={`${services}?aba=ordens&ordem=${order.id}`}>
              <span><strong>{order.title}</strong><small>Ordem de serviço · {orderLabels[order.status]}</small></span>
              <b>{money(order.total_cents)}</b>
            </Link>
          </li>)}
        </ul>}
      {(client.estimates.length === 50 || client.orders.length === 50) &&
        <p className="field-help">Este histórico mostra até 50 registros por tipo. <Link to={services}>Consultar todos em Serviços</Link></p>}
      <AppointmentHistory business={business} clientId={client.id} canCreate={!client.archived_at} />
    </>}
  </section>;
}
