import { ArrowLeft, BriefcaseBusiness, CalendarDays, ClipboardList, LayoutDashboard, UsersRound, Wallet } from 'lucide-react';
import { useEffect } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { routes } from '../app/routes';
import { useAuth } from '../auth/AuthProvider';
import { AgendaSection } from './agenda/AgendaSection';
import { ClientsSection } from './ClientViews';
import { CrmOverview } from './CrmOverview';
import { useCrmBusinessSelection } from './CrmProvider';
import { FinanceSection } from './finance/FinanceSection';
import { useCrmRead } from './hooks';
import type { CrmBusiness } from './model';
import { ServicesSection } from './ServiceViews';
import { LoadState } from './shared';
import './crm.scss';

const modules = [
  { id: 'resumo', title: 'Resumo', icon: LayoutDashboard },
  { id: 'clientes', title: 'Clientes', icon: UsersRound },
  { id: 'servicos', title: 'Serviços', icon: ClipboardList },
  { id: 'agenda', title: 'Agenda', icon: CalendarDays },
  { id: 'financeiro', title: 'Financeiro', icon: Wallet },
] as const;

export function CrmPage() {
  const { session } = useAuth();
  return <CrmAccess key={session?.user.id ?? 'visitor'} />;
}

function CrmAccess() {
  const read = useCrmRead<CrmBusiness[]>('', 'businesses');
  const { businessId } = useParams();
  const navigate = useNavigate();
  const { preferredBusinessId, selectBusiness } = useCrmBusinessSelection();
  const selected = read.data?.find(item => item.id === (businessId ?? preferredBusinessId))
    ?? (businessId ? undefined : read.data?.[0]);
  const selectedId = selected?.id;
  useEffect(() => {
    if (businessId && selectedId && preferredBusinessId !== selectedId) selectBusiness(selectedId);
  }, [businessId, preferredBusinessId, selectedId, selectBusiness]);
  if (!businessId && preferredBusinessId && selectedId) {
    return <Navigate to={`${routes.management}/${selectedId}`} replace />;
  }
  return <div className="crm-page">
    <header className="crm-heading">
      <div className="crm-brand-mark"><BriefcaseBusiness size={22} aria-hidden="true" /></div>
      <div className="crm-heading__identity">
        <h1 id="page-title" tabIndex={-1}>Minha Gestão</h1>
        {selected && <div className="crm-business-selector">
          <label className="sr-only" htmlFor="crm-business">Meu negócio</label>
          <select id="crm-business" value={selected.id} onChange={event => navigate(`${routes.management}/${event.target.value}`)}>
            {read.data?.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </div>}
      </div>
      <Link className="crm-account-link" to={routes.account} aria-label="Voltar à Conta"><ArrowLeft size={20} aria-hidden="true" /></Link>
    </header>
    <LoadState {...read} retry={read.refresh} />
    {read.data && !selected && <section className="crm-section" aria-label="Acesso à gestão">
      {businessId ? <p>Não há acesso autorizado a este negócio. Entre como proprietário ou administrador de um negócio disponível.</p> : <>
        <p>Crie um perfil profissional para organizar clientes, orçamentos e serviços em um só lugar.</p>
        <div className="crm-actions"><Link className="button button--primary" to="/conta/profissional/cadastro">Criar perfil profissional</Link></div>
      </>}
    </section>}
    {selected && <Workspace key={selected.id} business={selected.id} />}
  </div>;
}

function Workspace({ business }: { business: string }) {
  const { section } = useParams();
  const active = section ?? 'resumo';
  const base = `${routes.management}/${business}`;
  return <>
    <nav className="crm-tabs" aria-label="Navegação de Minha Gestão">
      {modules.map(({ id, title, icon: Icon }) => <Link key={id} aria-current={active === id ? 'page' : undefined}
        to={id === 'resumo' ? base : `${base}/${id}`}>
        <Icon size={18} aria-hidden="true" /><span>{title}</span>
      </Link>)}
    </nav>
    {active === 'resumo' && <CrmOverview business={business} base={base} />}
    {active === 'clientes' && <ClientsSection business={business} />}
    {active === 'servicos' && <ServicesSection business={business} />}
    {active === 'agenda' && <AgendaSection business={business} />}
    {active === 'financeiro' && <FinanceSection business={business} />}
    {!modules.some(module => module.id === active) && <section className="crm-section">
      <h2>Página indisponível</h2><Link className="text-link" to={base}>Voltar ao resumo</Link>
    </section>}
  </>;
}
