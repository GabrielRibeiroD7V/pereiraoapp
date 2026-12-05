import {FinanceSection} from './finance/FinanceSection';
import {AgendaSection} from './agenda/AgendaSection';
import {BriefcaseBusiness,UsersRound,ClipboardList,CalendarDays,Wallet,LayoutDashboard,ArrowLeft,ArrowUpRight,LockKeyhole} from 'lucide-react';
import {Link,Navigate,useNavigate,useParams} from 'react-router-dom';
import {useEffect} from 'react';
import {useAuth} from '../auth/AuthProvider';
import {routes} from '../app/routes';
import {useCrmBusinessSelection} from './CrmProvider';
import {useCrmRead} from './hooks';
import type {CrmBusiness,Dashboard} from './model';
import {ClientsSection} from './ClientViews';
import {ServicesSection} from './ServiceViews';
import {LoadState} from './shared';
import './crm.scss';
const modules=[{id:'clientes',title:'Clientes',description:'Contatos e histórico de atendimento.',icon:UsersRound},{id:'servicos',title:'Serviços',description:'Orçamentos e trabalhos em andamento.',icon:ClipboardList},{id:'agenda',title:'Agenda',description:'Atendimentos e compromissos.',icon:CalendarDays},{id:'financeiro',title:'Financeiro',description:'Receitas, despesas e valores a receber.',icon:Wallet}];
export function CrmPage(){const {session}=useAuth();return <CrmAccess key={session?.user.id??'visitor'}/>;}
function CrmAccess(){
 const read=useCrmRead<CrmBusiness[]>('','businesses'),{businessId}=useParams(),navigate=useNavigate();
 const {preferredBusinessId,selectBusiness}=useCrmBusinessSelection();
 const selected = read.data?.find(b => b.id === (businessId ?? preferredBusinessId)) ?? (businessId ? undefined : read.data?.[0]);
 const selectedId = selected?.id;
 useEffect(() => {
  if (businessId && selectedId && preferredBusinessId !== selectedId) selectBusiness(selectedId);
 }, [businessId, preferredBusinessId, selectedId, selectBusiness]);
 if (!businessId && preferredBusinessId && selectedId) {
  return <Navigate to={`${routes.management}/${selectedId}`} replace />;
 }
 return <div className="crm-page"><Link className="back-link" to={routes.account}><ArrowLeft size={16}/>Voltar à Conta</Link><LoadState {...read} retry={read.refresh}/>{read.data&&!selected&&<section className="crm-section">
  <h1>Minha Gestão</h1>
  {businessId ? <p>Não há acesso autorizado a este negócio. Entre como proprietário ou administrador de um negócio disponível.</p> : <>
   <p>Crie um perfil profissional para organizar clientes, orçamentos e serviços em um só lugar.</p>
   <div className="crm-actions"><Link className="button button--primary" to="/conta/profissional/cadastro">Criar perfil profissional</Link></div>
  </>}
 </section>}{selected&&<>
 <header className="crm-heading"><div className="crm-brand-mark"><BriefcaseBusiness size={26}/></div><div><span className="crm-eyebrow">Seu negócio, mais organizado</span><h1>Minha Gestão</h1><p>{selected.name}</p></div><span className="crm-private"><LockKeyhole size={14}/>Espaço privado</span></header>
 <div className="crm-business-selector"><label htmlFor="crm-business">Meu negócio</label><select id="crm-business" value={selected.id} onChange={e=>navigate(`/conta/gestao/${e.target.value}`)}>{read.data!.map(b=><option value={b.id} key={b.id}>{b.name} · {b.type==='empresa'?'Empresa':'Autônomo'}</option>)}</select></div>
 <Workspace key={selected.id} business={selected}/>
 </>}</div>;
}
function Workspace({business}:{business:CrmBusiness}){
 const {section}=useParams(),active=section??'resumo';
 return <><nav className="crm-tabs" aria-label="Navegação de Minha Gestão"><Link aria-current={active==='resumo'?'page':undefined} to={`/conta/gestao/${business.id}`}><LayoutDashboard size={17}/>Resumo</Link>{modules.map(m=><Link key={m.id} aria-current={active===m.id?'page':undefined} to={`/conta/gestao/${business.id}/${m.id}`}><m.icon size={17}/>{m.title}</Link>)}</nav>
 {active==='resumo'?<Overview business={business}/>:active==='clientes'?<ClientsSection business={business.id}/>:active==='servicos'?<ServicesSection business={business.id}/>:active==='agenda'?<AgendaSection business={business.id}/>:active==='financeiro'?<FinanceSection business={business.id}/>:<section className="crm-section"><h2>{active==='agenda'?'Agenda':active==='financeiro'?'Financeiro':'Página indisponível'}</h2><p>Este módulo ainda não está disponível. Seus dados não serão alterados.</p><Link className="text-link" to={`/conta/gestao/${business.id}`}>Voltar ao resumo</Link></section>}</>;
}
function Overview({business}:{business:CrmBusiness}){
 const read=useCrmRead<Dashboard>(business.id,'dashboard');
 return <><section className="crm-overview"><div><span className="crm-eyebrow">Visão geral</span><h2>Vamos cuidar do seu negócio?</h2><p>Organize seus clientes e acompanhe cada etapa dos trabalhos.</p></div></section><LoadState {...read} retry={read.refresh}/>
 <div className="crm-kpis" aria-label="Indicadores do negócio">{[['Clientes cadastrados',read.data?.clients],['Orçamentos abertos',read.data?.open_estimates],['Serviços em aberto',read.data?.active_orders],['Orçamentos aprovados',read.data?.approved_estimates]].map(([label,value])=><article key={label}><span>{label}</span><strong>{value===undefined?'—':value}</strong></article>)}</div>
 <section className="crm-modules" aria-label="Módulos de gestão">{modules.map(m=><article key={m.id}><span className="crm-module-icon"><m.icon size={24}/></span><h3>{m.title}</h3><p>{m.description}</p><Link className="text-link" to={`/conta/gestao/${business.id}/${m.id}`}>Acessar {m.title.toLowerCase()} <ArrowUpRight size={16}/></Link></article>)}</section>
 <p className="crm-footnote">Dados privados de {business.name}. Organize clientes, serviços, agenda e financeiro em um só lugar.</p></>;
}
