import { CalendarDays, ClipboardList, Clock3, Plus, UsersRound, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAgendaRead } from './agenda/AgendaProvider';
import { addDays, dayBoundary, localDateTime, when } from './agenda/model';
import type { AgendaContext, AgendaPage } from './agenda/model';
import { useFinanceRead } from './finance/FinanceProvider';
import { dateLabel, financeMoney, monthRange } from './finance/model';
import type { FinanceContext, FinanceSummary } from './finance/model';
import { useCrmRead } from './hooks';
import type { Dashboard } from './model';
import { LoadState } from './shared';

const shortcuts = [
  { path: 'clientes', title: 'Novo cliente', icon: UsersRound },
  { path: 'servicos', title: 'Novo orçamento', icon: ClipboardList },
  { path: 'agenda', title: 'Agendar', icon: CalendarDays },
  { path: 'financeiro', title: 'Novo lançamento', icon: Wallet },
] as const;

export function CrmOverview({ business, base }: { business: string; base: string }) {
  const dashboard = useCrmRead<Dashboard>(business, 'dashboard');
  const agendaContext = useAgendaRead<AgendaContext>(business, 'context');
  const financeContext = useFinanceRead<FinanceContext>(business, 'context');
  const [now, setNow] = useState(() => new Date());
  const zone = agendaContext.data?.timezone;
  const today = zone ? localDateTime(now, zone).slice(0, 10) : '';
  const agenda = useAgendaRead<AgendaPage>(business, 'list', zone ? {
    from: now.toISOString(), to: dayBoundary(addDays(today, 7), zone), status: 'scheduled', page: 1,
  } : {}, Boolean(zone));
  const financeToday = financeContext.data?.today;
  const finance = useFinanceRead<FinanceSummary>(business, 'summary',
    financeToday ? monthRange(financeToday) : {}, Boolean(financeToday));
  const counts = dashboard.data;
  const indicators = [
    { title: 'Clientes ativos', value: counts?.clients, icon: UsersRound, path: 'clientes' },
    { title: 'Orçamentos abertos', value: counts?.open_estimates, icon: ClipboardList, path: 'servicos' },
    { title: 'Serviços em aberto', value: counts?.active_orders, icon: Clock3, path: 'servicos?aba=ordens' },
    { title: 'Agendados em 7 dias', value: agenda.data?.total, icon: CalendarDays, path: 'agenda' },
  ];

  return <>
    <section className="crm-dashboard-section" aria-labelledby="crm-indicators-title">
      <h2 id="crm-indicators-title">Indicadores do negócio</h2>
      <LoadState {...dashboard} retry={dashboard.refresh} />
      <ul className="crm-kpis">
        {indicators.map(({ title, value, icon: Icon, path }) => <li key={path}>
          <Link to={`${base}/${path}`}>
            <Icon size={17} aria-hidden="true" />
            <strong>{typeof value === 'number' ? value : <span className="crm-metric-unavailable">—<span className="sr-only"> Dado indisponível</span></span>}</strong>
            <span>{title}</span>
            {path === 'servicos' && counts && <small>{counts.approved_estimates} aprovados</small>}
          </Link>
        </li>)}
      </ul>
    </section>
    <section className="crm-dashboard-section" aria-labelledby="crm-shortcuts-title">
      <h2 id="crm-shortcuts-title">Ações rápidas</h2>
      <nav className="crm-shortcuts" aria-labelledby="crm-shortcuts-title">
        {shortcuts.map(({ path, title, icon: Icon }) => <Link key={path} to={`${base}/${path}?novo=1`}>
          <Icon size={18} aria-hidden="true" /><span>{title}</span><Plus size={15} aria-hidden="true" />
        </Link>)}
      </nav>
    </section>

    <section className="crm-dashboard-section" aria-labelledby="crm-attention-title">
      <h2 id="crm-attention-title">Atenção agora</h2>
      {counts && counts.active_orders > 0 && <Link className="crm-attention-row" to={`${base}/servicos?aba=ordens`}>
        <ClipboardList size={18} aria-hidden="true" />
        <span><strong>Serviços pendentes</strong><small>Planejados ou em andamento</small></span>
        <b>{counts.active_orders}</b>
      </Link>}

      <div className="crm-attention-group">
        <h3>Próximos compromissos</h3>
        <LoadState loading={agendaContext.loading || agenda.loading}
          error={agendaContext.error || agenda.error ? 'Não foi possível carregar os compromissos.' : undefined}
          retry={() => {
            setNow(new Date());
            if (agendaContext.error) agendaContext.refresh();
            else agenda.refresh();
          }} />
        {agenda.data && zone && (agenda.data.items.length > 0 ? <ul className="crm-attention-list">
          {agenda.data.items.slice(0, 3).map(item => <li key={item.id}>
            <Link className="crm-attention-row" to={`${base}/agenda?atendimento=${encodeURIComponent(item.id)}`}>
              <CalendarDays size={18} aria-hidden="true" />
              <span><strong>{item.title}</strong><time dateTime={item.starts_at}>{when(item.starts_at, zone)}</time></span>
            </Link>
          </li>)}
        </ul> : <p>Nenhum compromisso agendado para este período.</p>)}
      </div>

      {finance.data && <DuePreview data={finance.data} base={base} />}
    </section>
    <section className="crm-dashboard-section" aria-labelledby="crm-finance-title">
      <h2 id="crm-finance-title">Resumo financeiro</h2>
      <LoadState loading={financeContext.loading || finance.loading}
        error={financeContext.error || finance.error ? 'Não foi possível carregar os indicadores financeiros.' : undefined}
        retry={financeContext.error ? financeContext.refresh : finance.refresh} />
      {finance.data && <div className="crm-finance-preview">
        <MoneyGroup title="Caixa realizado neste mês" metrics={[
          ['Recebido', finance.data.received_cents], ['Pago', finance.data.spent_cents],
        ]} />
        <MoneyGroup title="Saldo em aberto" metrics={[
          ['A receber', finance.data.receivable_cents], ['A pagar', finance.data.payable_cents],
        ]} />
      </div>}
    </section>
  </>;
}

function DuePreview({ data, base }: { data: FinanceSummary; base: string }) {
  const cutoff = addDays(data.today, 6);
  // O resumo financeiro já devolve as pendências mais próximas, em ordem de vencimento.
  const due = data.upcoming.filter(entry => entry.due_date <= cutoff).slice(0, 3);
  return <div className="crm-attention-group">
    <h3>Vencimentos</h3>
    {due.length ? <ul className="crm-attention-list">
      {due.map(entry => <li key={entry.id}>
        <Link className="crm-attention-row" to={`${base}/financeiro?lancamento=${encodeURIComponent(entry.id)}`}>
          <Wallet size={18} aria-hidden="true" />
          <span><strong>{entry.description}</strong><small>
            {entry.due_date < data.today && <b className="crm-overdue">Em atraso · </b>}
            <time dateTime={entry.due_date}>{dateLabel(entry.due_date)}</time>
          </small></span>
          <b>{entry.kind === 'income' ? 'A receber' : 'A pagar'}<br />{financeMoney(entry.balance_cents)}</b>
        </Link>
      </li>)}
    </ul> : <p>Nenhum vencimento pendente até {dateLabel(cutoff)}.</p>}
  </div>;
}

function MoneyGroup({ title, metrics }: { title: string; metrics: [string, string | number][] }) {
  return <div>
    <h3>{title}</h3>
    <dl>{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{financeMoney(value)}</dd></div>)}</dl>
  </div>;
}
