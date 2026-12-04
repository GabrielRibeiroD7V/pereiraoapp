import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import{WorkingHoursEditor}from'../hours/WorkingHours';
import {OffersPage} from '../offers/OfferViews';
import {useOffers} from '../offers/OffersProvider';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { FormField } from '../components/FormField';
import { SectionTabs } from '../components/SectionTabs';
import { Modal } from '../components/Modal';
import { BusinessStatus } from '../components/BusinessStatus';
import { useAuth } from '../auth/AuthProvider';
import { useProfessionalRepository } from '../professional/ProfessionalProvider';
import { normalizeRegistration, professionalError, validateRegistration } from '../professional/validation';
import type { EditableBusiness, ProfessionalCatalog, RegistrationInput } from '../professional/types';
import type { CategoryId } from '../types/domain';
import { SpecialtyPicker } from '../specialties/SpecialtyPicker';
import { CitySelect } from '../locations/CitySelect';
import { ServiceAreaPicker } from '../locations/ServiceAreaPicker';
import { useWorkRepository } from '../work/WorkProvider';
import { ProfilePhotoPicker } from '../work/ProfilePhotoPicker';
import { ManagedBusinessAvatar } from '../work/ManagedBusinessAvatar';
import { effectiveAvatarPath } from '../lib/mediaPath';
import { ServicesPage } from './ServicesPage';
import { PortfolioPage } from './PortfolioPage';
import { WorkPostsPage } from './WorkPostsPage';
import { ProfilePreviewPage } from './ProfilePreviewPage';

const sections = ['perfil', 'atendimento', 'conteudo', 'previa'];
export function ProfessionalEditorPage() {
  const offers=useOffers(true);
  const { businessId = '' } = useParams();
  const { session } = useAuth();
  const repository = useProfessionalRepository();
  const work = useWorkRepository();
  const navigate = useNavigate();
  const [query, setQuery] = useSearchParams();
  const requested = query.get('secao') ?? '';
  const section = sections.includes(requested) ? requested : 'perfil';
  const contentSection = ['servicos', 'fotos', 'publicacoes'].includes(query.get('conteudo') ?? '') ? query.get('conteudo')! : 'servicos';
  const [saved, setSaved] = useState<EditableBusiness | null>(null);
  const [input, setInput] = useState<RegistrationInput | null>(null);
  const [catalog, setCatalog] = useState<ProfessionalCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [formVersion, setFormVersion] = useState(0);
  const [leave, setLeave] = useState<string | null>(null);
  const [hoursDirty,setHoursDirty]=useState(false),[hoursBusy,setHoursBusy]=useState(false);
  const busy = useRef(false);
  const epoch = useRef(0);
  const dirty = !!input && !!saved && JSON.stringify(input) !== JSON.stringify(saved.input);
  useEffect(() => {
    let live = true;
    ++epoch.current;
    setSaved(null); setInput(null); setCatalog(null); setLoading(true); setPending(false); busy.current = false; setError(''); setNotice('');
    if (!repository) { setLoading(false); return; }
    void Promise.all([repository.getEditable(businessId), repository.getCatalog()]).then(([value, options]) => {
      if (live) { setSaved(value); setInput(value.input); setCatalog(options); }
    }).catch(cause => { if (live) setError(professionalError(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; ++epoch.current; };
  }, [repository, businessId, session?.user.id]);
  // Preserve edits when following links (including the bottom navigation) or reloading.
  useEffect(() => {
    if (!dirty && !pending && !hoursDirty && !hoursBusy) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const follow = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      event.preventDefault(); event.stopPropagation();
      if (!pending && !hoursBusy) setLeave(url.pathname + url.search + url.hash);
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', follow, true);
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', follow, true); };
  }, [dirty, pending, hoursDirty, hoursBusy]);
  function change<K extends keyof RegistrationInput>(key: K, value: RegistrationInput[K]) {
    setInput(current => current ? { ...current, [key]: value } : current); setError(''); setNotice('');
  }
  function primary(id: CategoryId) {
    if (!input) return;
    setInput({ ...input, categoryId: id, additionalCategoryIds: [...new Set([
      ...input.additionalCategoryIds.filter(value => value !== id),
      ...(catalog?.specialtiesAvailable !== false && input.categoryId && input.categoryId !== id && catalog?.categories.some(value => value.id === input.categoryId) ? [input.categoryId] : []),
    ])] }); setError(''); setNotice('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!input || !catalog || !repository || busy.current || (!dirty && saved?.business.status === 'published')) return;
    if (saved?.business.status !== 'published' && !repository.publication) { setError('Publicação indisponível. Tente novamente.'); return; }
    if (saved?.business.status !== 'published' && !normalizeRegistration(input).whatsapp) { setError('Informe o WhatsApp para publicar o perfil.'); return; }
    if(hoursDirty||hoursBusy){setError('Salve ou cancele os horários antes de salvar os demais dados do perfil.');return;}
    const message = validateRegistration(input, catalog, 3);
    if (message) { setError(message); return; }
    const requestEpoch = epoch.current;
    busy.current = true; setPending(true); setError(''); setNotice('');
    try {
      if (dirty) await repository.saveDraft(businessId, normalizeRegistration(input));
      // Refresh only from persisted data, including the concurrency snapshot for specialties.
      const current = await repository.getEditable(businessId);
      if (current.business.status !== 'published') await repository.publication!(businessId, 'publish', current.business.status);
      invalidatePublicQueries();
      const value = await repository.getEditable(businessId);
      if (epoch.current !== requestEpoch) return;
      setSaved(value); setInput(value.input); setRevision(value => value + 1);
      setFormVersion(value => value + 1);
      navigate(`/conta/profissional/${businessId}/perfil`, { replace: true, state: { saved: true } });
    } catch (cause) { if (epoch.current === requestEpoch) setError(professionalError(cause)); }
    finally { if (epoch.current === requestEpoch) { busy.current = false; setPending(false); } }
  }
  function contentChanged() {
    const requestEpoch = epoch.current;
    void repository?.getEditable(businessId).then(value => {
      if (epoch.current === requestEpoch) setSaved(current => current ? { ...current, business: value.business } : current);
    }).catch(() => { /* Text edits and their saved baseline must not be overwritten by a media refresh. */ });
    setRevision(value => value + 1);
  }
  function selectSection(id: string) { setQuery(current => { current.set('secao', id); return current; }, { replace: true }); }
  function discard() {
    if (saved) setInput(saved.input);
    navigate(`/conta/profissional/${businessId}/perfil`, { replace: true });
  }
  return <div className="profile-editor">
    <Link className="back-link" to={`/conta/profissional/${businessId}/perfil`}>Voltar ao perfil</Link>
    <PageHeader title="Editar perfil profissional"><p>Organize a apresentação e o conteúdo do seu negócio.</p></PageHeader>
    {loading && <p role="status">Carregando perfil…</p>}
    {!repository && <p role="status">Edição indisponível neste momento.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {notice && <p role="status" className="form-notice">{notice}</p>}
    {saved && input && catalog && <>
      <header className="profile-editor__identity" hidden={section === 'previa'}>
        <div className="profile-photo-controls" hidden={section !== 'perfil'} inert={pending}>{work ? <ProfilePhotoPicker actionLabel="Foto principal" businessId={businessId} path={effectiveAvatarPath(saved.business)} repository={work} onSaved={path => {
          setSaved(current => current ? { ...current, business: { ...current.business, profile_avatar_path: path } } : current);
          setRevision(value => value + 1);
        }} /> : <ManagedBusinessAvatar path={effectiveAvatarPath(saved.business)} />}</div>
        <div><strong>{saved.input.name}</strong><p>{saved.input.type === 'empresa' ? 'Empresa' : 'Profissional autônomo'}</p><BusinessStatus status={saved.business.status} /></div>
      </header>
      <div className="profile-editor__service-entry" hidden={section === 'previa' || (section === 'conteudo' && contentSection === 'servicos')}><div><strong>Serviços e preços</strong><p className="field-help">Apresente o que você oferece e quanto cobra.</p></div><button type="button" className="button button--primary" disabled={pending} onClick={() => setQuery(current => { current.set('secao', 'conteudo'); current.set('conteudo', 'servicos'); current.set('acao', offers?'servico':'adicionar-servico'); return current; }, { replace: true })}>Adicionar serviço</button></div>
      <p hidden={section !== 'perfil'} className="field-help">Foto principal é o retrato do perfil. Ela não é adicionada às fotografias de trabalhos.</p>
      <div className="auth-form profile-editor__form" aria-busy={pending}>
        <p className="profile-editor__save-state" role="status">{dirty||hoursDirty ? 'Há alterações não salvas. A prévia continua mostrando a versão gravada.' : 'Você está editando os dados salvos.'}</p>
        <SectionTabs label="Editar conteúdo profissional" selectedId={section} onSelect={selectSection} sections={[
          { id: 'perfil', label: 'Perfil', content: <form id="profile-identity-form" key={formVersion} onSubmit={save} noValidate><fieldset disabled={pending} className="profile-editor__fields"><legend className="visually-hidden">Identidade e especialidades</legend>
            <div className="form-field"><label htmlFor="edit-provider-type">Tipo de prestador</label><select id="edit-provider-type" value={input.type} onChange={event => change('type', event.target.value as RegistrationInput['type'])}><option value="autonomo">Profissional autônomo</option><option value="empresa">Empresa</option></select></div>
            <FormField id="edit-business-name" label={input.type === 'empresa' ? 'Nome da empresa' : 'Nome profissional'} value={input.name} onChange={event => change('name', event.target.value)} maxLength={120} required />
            <div className="form-field"><label htmlFor="edit-business-bio">Bio</label><textarea id="edit-business-bio" value={input.description} rows={4} maxLength={3000} onChange={event => change('description', event.target.value)} /></div>
            <div className="form-field"><label htmlFor="edit-category">Categoria principal</label><select id="edit-category" value={input.categoryId} onChange={event => primary(event.target.value as CategoryId)} required><option value="" disabled>Selecione</option>{catalog.categories.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></div>
            {catalog.specialtiesAvailable !== false ? <SpecialtyPicker categories={catalog.categories} primaryId={input.categoryId} selected={input.additionalCategoryIds} onChange={ids => change('additionalCategoryIds', ids)} /> : <p className="field-help">Especialidades adicionais indisponíveis. A categoria principal foi preservada.</p>}
          </fieldset></form> },
          { id: 'atendimento', label: 'Atendimento', content: <><form id="profile-coverage-form" key={formVersion} onSubmit={save} noValidate><fieldset disabled={pending} className="profile-editor__fields"><legend className="visually-hidden">Cidades e contatos públicos</legend>
            <CitySelect id="edit-city" label="Cidade de origem" cities={catalog.cities.map(value => ({ ...value, stateCode: value.state_code }))} value={input.cityId} required onChange={value => change('cityId', value)} />
            <p><Link className="button button--secondary" to={`/conta/profissional/${businessId}/equipe-localizacao`}>{input.type === 'empresa' ? 'Equipe e endereço de atendimento' : 'Endereço e modo de atendimento'}</Link></p><ServiceAreaPicker cities={catalog.cities.map(value => ({ ...value, stateCode: value.state_code }))} originId={input.cityId} selectedIds={input.areaCityIds} onChange={ids => change('areaCityIds', ids)} />
            <FormField id="edit-whatsapp" label="WhatsApp" type="tel" placeholder={catalog.cities.find(city => city.id === input.cityId)?.state_code === 'PY' ? '+595 + número' : '+55 + DDD + número'} value={input.whatsapp} maxLength={24} onChange={event => change('whatsapp', event.target.value)} />
            <p className="field-help">Informe país e DDD. Obrigatório antes de colocar o perfil no ar.</p>
            <FormField id="edit-instagram" label="Instagram (opcional)" value={input.instagram} maxLength={31} onChange={event => change('instagram', event.target.value)} />
          </fieldset></form><WorkingHoursEditor key={businessId} businessId={businessId} state={catalog.cities.find(c=>c.id===input.cityId)?.state_code} onDirty={setHoursDirty} onBusy={setHoursBusy} onSaved={()=>setRevision(n=>n+1)}/></> },
          { id: 'conteudo', label: 'Conteúdo', content: <section className="profile-editor__content" aria-label="Gerenciar conteúdo salvo">
            <h2>Conteúdo do perfil</h2><p className="field-help">Gerencie o conteúdo deste negócio aqui. Cada operação tem sua própria confirmação; Salvar alterações é apenas para os dados do perfil.</p>
            <SectionTabs label="Gerenciar serviços, fotos e publicações" selectedId={contentSection} onSelect={id => setQuery(current => { current.set('conteudo', id); return current; }, { replace: true })} sections={[
              { id: 'servicos', label: offers?'Serviços e produtos':'Serviços e preços', content: section === 'conteudo' && contentSection === 'servicos' && (offers?<OffersPage embedded/>:<ServicesPage embedded onChanged={contentChanged} startNew={query.get('acao') === 'adicionar-servico'} onStartNew={() => setQuery(current => { current.delete('acao'); return current; }, { replace: true })} />) },
              { id: 'fotos', label: 'Fotos de trabalhos', content: section === 'conteudo' && contentSection === 'fotos' && <PortfolioPage embedded onChanged={contentChanged} /> },
              { id: 'publicacoes', label: 'Publicações', content: section === 'conteudo' && contentSection === 'publicacoes' && <WorkPostsPage embedded onChanged={contentChanged} /> },
            ]} />
          </section> },
          { id: 'previa', label: 'Prévia', content: <section aria-label="Prévia dos dados salvos"><p className="form-notice">Prévia privada dos dados salvos. Alterações ainda não salvas não aparecem aqui.</p>{section === 'previa' && <ProfilePreviewPage key={`${businessId}:${revision}`} businessIdOverride={businessId} embedded readOnly />}</section> },
        ]} />
      </div>
      <p hidden={section !== 'perfil'}><Link className="button button--secondary" to={`/conta/profissional/${businessId}/apresentacao`}>{input.type === 'empresa' ? 'Atuação, título e LinkedIn' : 'Profissão, título e LinkedIn'}</Link></p>
      {(section === 'perfil' || section === 'atendimento') && <div className="profile-editor__actions"><button type="submit" form={section === 'perfil' ? 'profile-identity-form' : 'profile-coverage-form'} className="button button--primary" disabled={pending || (!dirty && saved.business.status === 'published')}>{pending ? 'Salvando…' : saved.business.status === 'published' ? 'Salvar alterações' : 'Publicar meu perfil'}</button><button type="button" className="button button--secondary" disabled={pending || !dirty} onClick={discard}>Cancelar alterações</button></div>}
      <p className="field-help">Ao confirmar a publicação, seu perfil ficará disponível aos clientes.</p>
    </>}
    {leave && <Modal title="Descartar alterações não salvas?" onClose={() => setLeave(null)}><p>As informações ainda não salvas não aparecerão na prévia.</p><div className="work-actions"><button type="button" className="button button--secondary" onClick={() => setLeave(null)}>Continuar editando</button><button type="button" className="button button--primary" onClick={() => { const destination = leave; setLeave(null); navigate(destination, { state: { businessId } }); }}>Descartar e sair</button></div></Modal>}
  </div>;
}
