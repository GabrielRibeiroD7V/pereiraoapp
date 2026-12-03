import{HoursFields}from'../hours/WorkingHours';
import{useHoursRepository}from'../hours/HoursProvider';
import{emptyHours,validateHours}from'../hours/model';
import {AttendanceFields} from '../businessPresence/AttendanceFields';
import {usePresenceSource} from '../businessPresence/PresenceProvider';
import {emptyLocation,locationError} from '../businessPresence/model';
import type {Location} from '../businessPresence/model';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { FormField } from '../components/FormField';
import { useAuth } from '../auth/AuthProvider';
import { PresentationFields } from '../presentation/PresentationFields';
import { usePresentationRepository } from '../presentation/PresentationProvider';
import { emptyPresentation, validatePresentation } from '../presentation/model';
import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import { useProfessionalRepository } from '../professional/ProfessionalProvider';
import type { ProfessionalCatalog, RegistrationInput } from '../professional/types';
import { createRegistrationSlug, emptyRegistration, normalizeRegistration, professionalError, validateRegistration } from '../professional/validation';
import { useRegistrationBackup, useRegistrationBackupAutosave } from '../professional/useRegistrationBackup';
import type { RegistrationBackup } from '../professional/registrationBackup';
import { clearRegistrationSession, readRegistrationSession, writeRegistrationSession } from '../professional/registrationSession';
import { clearCheckpoint, readCheckpoint, writeCheckpoint } from '../professional/checkpoint';
import type { Checkpoint } from '../professional/checkpoint';
import { ArrowLeft, ArrowRight, Building2, ShieldCheck, UserRound } from 'lucide-react';
import { SpecialtyPicker } from '../specialties/SpecialtyPicker';
import type { CategoryId } from '../types/domain';
import { CategoryIcon } from '../components/CategoryIcon';
import { CitySelect } from '../locations/CitySelect';
import { ServiceAreaPicker } from '../locations/ServiceAreaPicker';
import { StepProgress } from '../components/StepProgress';
import { useWorkRepository } from '../work/WorkProvider';
import { ProfilePhotoPicker } from '../work/ProfilePhotoPicker';
import { effectiveAvatarPath } from '../lib/mediaPath';

const steps = ['Seu negócio', 'Contato e publicação'];
const stepTitles = ['Conte sobre seu trabalho', 'Contatos e revisão'];
export function ProfessionalRegistrationPage() {
  const repository = useProfessionalRepository();
  const workRepository = useWorkRepository();
  const presentationRepository = usePresentationRepository();
  const [presentation, setPresentation] = useState(emptyPresentation);
  const presentationDirty = useRef(false);
  const hoursRepository=useHoursRepository();
  const[hours,setHours]=useState(()=>emptyHours()),[hoursAvailable,setHoursAvailable]=useState(false),[hoursLoadError,setHoursLoadError]=useState(false);
  const { session } = useAuth();
  const uid = session?.user.id ?? '';
  const { businessId } = useParams();
  const navigate = useNavigate();
  const backupRepository = businessId ? undefined : repository?.registrationBackup;
  const { initialize, persist, finish, hasUnsavedChanges, status: backupStatus } = useRegistrationBackup(uid, backupRepository);
  const [restored, setRestored] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [attendance, setAttendance] = useState<Location | null>(null);
  const [catalog, setCatalog] = useState<ProfessionalCatalog | null>(null);
  const [input, setInput] = useState<RegistrationInput>({ ...emptyRegistration });
  // Mantém os valores 2 e 3 gravados pelos cadastros anteriores.
  const [step, setStep] = useState(2);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const checkpoint = useRef<Checkpoint | null>(null);
  const submitting = useRef(false);
  const completed = useRef(false);
  const [savedInTab, setSavedInTab] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    let live = true;
    setLoading(true); setError(null); setCatalog(null);
    if (!repository) { setLoading(false); return; }
    async function load() {
      const local = businessId ? null : readRegistrationSession(uid);
      const [values, remoteResult] = await Promise.all([
        repository!.getCatalog().catch(error => {
          if (local) return local.catalog;
          throw error;
        }),
        uid && backupRepository
          ? backupRepository.read(uid).then(value => ({ value, unavailable: false })).catch(error => {
            if (local) return { value: null, unavailable: true };
            throw error;
          })
          : { value: null, unavailable: true },
      ]);
      const remote = remoteResult.value;
      const useLocal = !!local && (local.pending || remoteResult.unavailable);
      const backup = useLocal ? local.backup : remote;
      const localCheckpoint = businessId ? null : readCheckpoint(uid);
      const saved = localCheckpoint?.businessId ? localCheckpoint : backup?.checkpoint ?? localCheckpoint;
      const id = businessId ?? saved?.businessId;
      const existing = id ? await repository!.getEditable(id).catch(error => {
        if (local && navigator.onLine === false) return null;
        throw error;
      }) : null;
      if (!live) return;
      if (!businessId && existing?.business.status === 'published' && id) {
        clearCheckpoint(uid);
        completed.current = true;
        clearRegistrationSession(uid);
        void finish().catch(() => {});
        navigate(`/conta/profissional/${id}/perfil`, { replace: true, state: { published: true, businessId: id } });
        return;
      }
      presentationDirty.current = backup?.presentationDirty ?? false;
      if (id && presentationRepository && !presentationDirty.current) {
        void presentationRepository.get(id).then(result => {
          if (live && !presentationDirty.current && result.available) setPresentation(result.data);
        }).catch(() => {});
      }
      let hoursAvailable=false,hoursData:import('../hours/model').WorkingHours|null=null,hoursFailed=false;
      try{hoursAvailable=hoursRepository?await hoursRepository.available():false;if(hoursAvailable&&id)hoursData=(await hoursRepository!.get(id)).data;}catch{hoursFailed=true;}

      if (!live) return;
      setHoursAvailable(hoursAvailable&&!hoursFailed);setHoursLoadError(hoursFailed);
      const nextInput = backup?.input ?? existing?.input ?? { ...emptyRegistration };
      const nextHours = backup?.hours ?? hoursData ?? emptyHours(values.cities.find(c => c.id === nextInput.cityId)?.state_code);
      const nextStep = backup
        ? backup.step === 3 && !validateRegistration(nextInput, values, 2) ? 3 : 2
        : 2;
      const nextAttendance = backup?.attendance ?? null;
      const nextPresentation = backup?.presentation ?? emptyPresentation;
      initialize({ input: nextInput, step: nextStep, hours: nextHours, attendance: nextAttendance,
        presentation: nextPresentation, presentationDirty: presentationDirty.current, checkpoint: saved }, !!remote, useLocal && !!local?.pending);
      setRestored(!!backup);
      setHours(nextHours);
      setAttendance(nextAttendance);
      setPresentation(nextPresentation);
      setStep(nextStep);
      checkpoint.current = saved;
      setSavedId(id ?? null);
      setPhotoPath(existing ? effectiveAvatarPath(existing.business) : null);
      setCatalog(values);
      setInput(nextInput);
    }
    void load().catch((cause: unknown) => { if (live) setError(professionalError(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [repository, hoursRepository, presentationRepository, businessId, uid, backupRepository, initialize, finish, navigate, loadAttempt]);
  useEffect(() => {
    if (previousStep.current !== step) heading.current?.focus();
    previousStep.current = step;
  }, [step]);

  function change<K extends keyof RegistrationInput>(name: K, value: RegistrationInput[K]) {
    setInput((current) => ({ ...current, [name]: value }));
    if(name==='cityId'&&!hours.enabled&&!hours.updatedAt)setHours(emptyHours(catalog?.cities.find(c=>c.id===value)?.state_code));
    setError(null);
  }
  function choosePrimary(id: CategoryId) {
    setInput(current => ({ ...current, categoryId: id,
      additionalCategoryIds: [...new Set([
        ...current.additionalCategoryIds.filter(value => value !== id),
        ...(catalog?.specialtiesAvailable !== false && current.categoryId && current.categoryId !== id && catalog?.categories.some(category => category.id === current.categoryId) ? [current.categoryId] : []),
      ])],
    }));
    setError(null);
  }
  const presence=usePresenceSource();
  const snapshot = useMemo<RegistrationBackup | null>(() => !catalog || loading || businessId || !uid ? null : {
    input, step, hours, attendance, presentation, presentationDirty: presentationDirty.current, checkpoint: checkpoint.current,
  }, [catalog, loading, businessId, uid, input, step, hours, attendance, presentation, savedId]);
  useEffect(() => {
    if (snapshot && catalog && !completed.current) {
      setSavedInTab(writeRegistrationSession(uid, {
        backup: snapshot, catalog, pending: !backupRepository || hasUnsavedChanges(snapshot),
      }));
    }
  }, [snapshot, catalog, uid, backupStatus, backupRepository, hasUnsavedChanges]);
  const needsUnloadWarning = useCallback((value: RegistrationBackup) => (
    !savedInTab && hasUnsavedChanges(value)
  ), [savedInTab, hasUnsavedChanges]);
  useRegistrationBackupAutosave(snapshot, persist, needsUnloadWarning);
  async function preparePhotoEntry(){
    if (!catalog || !repository || !workRepository || submitting.current || savedId || businessId) return;
    const validation = validateRegistration(input,catalog,2);
    if(validation){setError(validation);setStep(2);return;}
    submitting.current=true;setPending(true);setError(null);
    try {
      const attempt = checkpoint.current ?? { slug: createRegistrationSlug(input.name) };
      checkpoint.current=attempt; writeCheckpoint(uid,attempt);
      if(snapshot) persist({...snapshot,checkpoint:attempt});
      const normalized=normalizeRegistration(input);
      const id=await repository.createDraft(normalized,attempt.slug);
      checkpoint.current={...attempt,businessId:id};
      setSavedId(id);writeCheckpoint(uid,checkpoint.current);
      if(snapshot) persist({...snapshot,checkpoint:checkpoint.current});
      await repository.saveDraft(id,normalized);
    }catch(cause){setError(professionalError(cause));}
    finally{submitting.current=false;setPending(false);}
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog || !repository || submitting.current) return;
    const message = validateRegistration(input, catalog, step);
    if (message) { setError(message); return; }
    if(step===3&&attendance&&locationError(attendance)){setError(locationError(attendance));return;}
    if (step < 3) { setStep(step + 1); return; }
    if (!normalizeRegistration(input).whatsapp) { setError('Informe o WhatsApp antes de publicar.'); return; }
    const presentationError = validatePresentation(presentation);
    if (presentationError) { setError(presentationError); return; }
    if (!repository.publication) { setError('Publicação indisponível. Tente novamente.'); return; }
    const hoursError=validateHours(hours);if(hoursError){setError(hoursError);return;}
    submitting.current = true; setPending(true); setError(null);
    const normalized = normalizeRegistration(input);
    let savingHours=false;
    try {
      const attempt = checkpoint.current ?? { slug: createRegistrationSlug(input.name) };
      checkpoint.current = attempt;
      if (!businessId) writeCheckpoint(uid, attempt);
      if (snapshot) persist({ ...snapshot, checkpoint: attempt });
      const id = businessId ?? savedId ?? await repository.createDraft(normalized, attempt.slug);
      setSavedId(id);
      checkpoint.current = { ...attempt, businessId: id };
      if (!businessId) writeCheckpoint(uid, checkpoint.current);
      if (snapshot) persist({ ...snapshot, checkpoint: checkpoint.current });
      await repository.saveDraft(id, normalized);
      if(hoursAvailable && (hours.enabled || hours.updatedAt)){savingHours=true;if(!hoursRepository||!hoursAvailable)throw Error('Horários indisponíveis. Os dados do perfil foram preservados.');await hoursRepository.save(id,hours);savingHours=false;}
      if(attendance){
        if(!presence)throw new Error('Local de atendimento indisponível; os dados foram preservados.');
        const saved=await presence.read(id,true);
        await presence.command(id,'location',{...attendance,version:saved.location?.version??0});
      }
      if (presentationDirty.current && presentationRepository) {
        await presentationRepository.save(id, presentation);
      }
      const editable = await repository.getEditable(id);
      if (editable.business.status !== 'published') await repository.publication(id, 'publish', editable.business.status);
      invalidatePublicQueries();
      completed.current = true;
      clearRegistrationSession(uid);
      if (!businessId || readCheckpoint(uid)?.businessId === id) clearCheckpoint(uid);
      void finish().catch(() => {});
      navigate(`/conta/profissional/${id}/perfil`, { replace: true, state: { published: true, businessId: id } });
    } catch (cause) {
      if (typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === '23505' && !checkpoint.current?.businessId) {
        checkpoint.current = null; clearCheckpoint(uid);
        if (snapshot) persist({ ...snapshot, checkpoint: null });
      }
      setError(savingHours?'Os dados do perfil foram preservados, mas não foi possível confirmar os horários. Recarregue o cadastro salvo antes de tentar novamente.':professionalError(cause));
    } finally { submitting.current = false; setPending(false); }
  }

  return <div className="registration-page">
    <Link className="back-link" to="/conta" state={{ businessId: businessId ?? savedId }}><ArrowLeft size={17} aria-hidden="true" />Voltar ao meu perfil</Link>
    <PageHeader title={businessId ? 'Editar perfil profissional' : 'Anunciar meus serviços'}><p>Seu próximo cliente começa conhecendo seu trabalho.</p></PageHeader>
    {loading && <p role="status">Carregando informações do cadastro…</p>}
    {!repository && <p role="status" className="form-notice">O cadastro ainda está sendo preparado. Continue explorando o PEREIRÃO.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {!loading && !catalog && repository && error && <button type="button" className="button button--secondary" onClick={() => setLoadAttempt(attempt => attempt + 1)}>Tentar carregar novamente</button>}
    {restored && <p className="form-notice">Seu progresso foi recuperado.</p>}
    {catalog && (backupRepository || savedInTab) && <p role="status" className="field-help">{
      backupStatus === 'error' ? (savedInTab ? 'Progresso salvo nesta aba. A sincronização com sua conta está pendente. ' : 'Não foi possível salvar o progresso. ') : backupStatus === 'saving'
        ? 'Salvando progresso…' : backupStatus === 'saved' ? 'Progresso salvo na sua conta.' : savedInTab ? 'Seu progresso é salvo nesta aba.' : 'Seu progresso é salvo automaticamente na sua conta.'
    }{backupStatus === 'error' && snapshot && <button type="button" className="text-link" onClick={() => persist(snapshot)}>Tentar salvar novamente</button>}</p>}
    {savedId && !businessId && <p className="form-notice">Seus dados foram preservados. Ao tentar novamente, continuaremos no mesmo perfil.</p>}
    {catalog && <>
      {(catalog.categories.length === 0 || catalog.cities.length === 0) && <p role="status" className="form-notice">Ainda não há cidade ou categoria disponível para concluir o cadastro.</p>}
      <StepProgress labels={steps} step={step - 1} />
      <div className="registration-section-heading"><h2 ref={heading} tabIndex={-1} className="registration-title">{stepTitles[step - 2]}</h2></div>
      <form className="auth-form" onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="registration-fields">
          {step === 2 && <fieldset className="provider-choice"><legend className="visually-hidden">Tipo de prestador</legend>
            <label className={input.type === 'autonomo' ? 'is-selected' : ''}><input aria-label="Profissional autônomo" type="radio" name="provider_type" value="autonomo" checked={input.type === 'autonomo'} onChange={() => change('type', 'autonomo')} /><UserRound size={25} aria-hidden="true" /><strong>Profissional autônomo</strong><span>Seu trabalho, seu nome.</span></label>
            <label className={input.type === 'empresa' ? 'is-selected' : ''}><input aria-label="Empresa" type="radio" name="provider_type" value="empresa" checked={input.type === 'empresa'} onChange={() => change('type', 'empresa')} /><Building2 size={25} aria-hidden="true" /><strong>Empresa</strong><span>A presença do seu negócio.</span></label>
          </fieldset>}
          {step === 2 && <>
            <FormField id="business-name" label={input.type === 'empresa' ? 'Nome da empresa' : 'Nome profissional'} value={input.name} onChange={(event) => change('name', event.target.value)} maxLength={120} required />
            <fieldset className="category-picker"><legend>Categoria principal</legend><div className="category-picker__grid">{catalog.categories.map((category) => <label key={category.id} className={input.categoryId === category.id ? 'is-selected' : ''}>
              <input type="radio" name="main_category" value={category.id} aria-label={category.name} checked={input.categoryId === category.id} onChange={() => choosePrimary(category.id)} required /><CategoryIcon id={category.id} /><span>{category.name}</span>
            </label>)}</div></fieldset>
            {catalog.specialtiesAvailable === false ? <p className="field-help">As especialidades adicionais aguardam uma atualização do banco. Sua categoria principal continua disponível.</p> : <SpecialtyPicker categories={catalog.categories} primaryId={input.categoryId} selected={input.additionalCategoryIds} onChange={ids => change('additionalCategoryIds', ids)} />}
            <div className="form-field"><label htmlFor="business-description">Descrição</label><textarea id="business-description" value={input.description} placeholder="Ex.: Instalação e manutenção de ar-condicionado residencial e comercial." maxLength={3000} rows={3} onChange={(event) => change('description', event.target.value)} /><p className="field-help">Opcional. Você pode adicionar depois.</p></div>
            <CitySelect id="business-city" label="Cidade" cities={catalog.cities.map(city => ({ ...city, stateCode: city.state_code }))} value={input.cityId} required onChange={value => change('cityId', value)} />
            <p className="field-help">Escolha a cidade principal onde você atende. Adicione outras cidades somente se você trabalhar nelas.</p>
            <ServiceAreaPicker cities={catalog.cities.map(city => ({ ...city, stateCode: city.state_code }))} originId={input.cityId} selectedIds={input.areaCityIds} onChange={ids => change('areaCityIds', ids)} />
          </>}
          {step === 3 && <>
            <FormField id="business-whatsapp" label="WhatsApp" type="tel" autoComplete="tel" placeholder="55 + DDD + número" value={input.whatsapp} maxLength={24} onChange={(event) => change('whatsapp', event.target.value)} />
            <p className="field-help">Obrigatório para publicar seu perfil.</p>
              {(businessId || savedId) && step === 3 && <div className="registration-photo-link">
                <strong>Foto principal (opcional)</strong>
                <p>Adicione sua foto ou logo agora, antes de publicar. É a imagem que aparecerá no seu perfil profissional.</p>
                {workRepository ? <ProfilePhotoPicker businessId={businessId ?? savedId!} path={photoPath} repository={workRepository} onSaved={setPhotoPath} actionLabel={photoPath ? 'Trocar foto ou logo' : 'Adicionar foto ou logo'}/> : <p className="field-help">Envio de fotos indisponível nesta sessão. Você poderá adicionar a imagem depois.</p>}
              </div>}
              {!businessId && !savedId && step === 3 && workRepository && <div className="registration-photo-link"><strong>Foto principal (opcional)</strong><p>Adicione uma foto ou logo antes de publicar para que seu perfil já apareça completo.</p><button type="button" className="button button--secondary" disabled={pending} onClick={()=>void preparePhotoEntry()}>{pending?'Preparando…':'Adicionar foto ou logo agora'}</button></div>}
            <details className="registration-hours"><summary>Horários de atendimento (opcional)</summary><p className="field-help">Empresas e autônomos podem informar os horários. Sem preencher, o perfil mostra “Horário não informado”.</p><HoursFields value={hours} onChange={setHours} disabled={!hoursAvailable}/>{!hoursAvailable&&<p className="field-help">{hoursLoadError?'Horários indisponíveis agora. O perfil pode ser salvo sem alterar horários existentes.':'Horários aguardam ativação. Você pode continuar o cadastro.'}</p>}</details>
            <FormField id="business-instagram" label="Instagram (opcional)" placeholder="usuario" value={input.instagram} maxLength={31} onChange={(event) => change('instagram', event.target.value)} />
            {input.type === 'empresa' && <details className="private-details" open={Boolean(input.legalName || input.taxId) || undefined}><summary><ShieldCheck size={18} aria-hidden="true" />Dados empresariais privados <span>Opcional</span></summary>
              <fieldset className="legal-fields"><legend className="visually-hidden">Dados empresariais privados</legend><p className="field-help">Razão social e CNPJ não aparecem no perfil público.</p>
                <FormField id="business-legal-name" label="Razão social" value={input.legalName} maxLength={200} onChange={(event) => change('legalName', event.target.value)} />
                <FormField id="business-tax-id" label="CNPJ" value={input.taxId} inputMode="numeric" maxLength={18} onChange={(event) => change('taxId', event.target.value)} />
              </fieldset>
            </details>}
            <section aria-label="Revisão do cadastro" className="registration-review">
              <h3>Revise seu perfil</h3>
              <dl><dt>Nome</dt><dd>{input.name}</dd><dt>Tipo</dt><dd>{input.type === 'empresa' ? 'Empresa' : 'Profissional autônomo'}</dd>
                {input.description.trim() && <><dt>Bio</dt><dd>{input.description.trim()}</dd></>}
                <dt>Categoria</dt><dd>{catalog.categories.find((category) => category.id === input.categoryId)?.name}</dd>
                <dt>Adicionais</dt><dd>{input.additionalCategoryIds.length ? input.additionalCategoryIds.map(id => catalog.categories.find(category => category.id === id)?.name ?? id).join(', ') : 'Nenhuma'}</dd>
                <dt>Cidade de origem</dt><dd>{catalog.cities.filter(city => city.id === input.cityId).map(city => `${city.name}/${city.state_code}`)}</dd>
                <dt>Atendimento</dt><dd>{catalog.cities.filter((city) => normalizeRegistration(input).areaCityIds.includes(city.id)).map((city) => `${city.name}/${city.state_code}`).join(', ')}</dd>
              </dl>
              <p className="field-help">Ao confirmar, seus dados públicos ficarão disponíveis aos clientes.</p>
            </section>
          </>}
          {step === 3 && presentationRepository && <details className="registration-hours">
            <summary>Apresentação profissional (opcional)</summary>
            <PresentationFields input={presentation} company={input.type === 'empresa'} onChange={(key, value) => {
              presentationDirty.current = true;
              setPresentation(current => ({ ...current, [key]: value }));
              setError(null);
            }} />
          </details>}
          {step===3&&catalog&&<section aria-label="Local de atendimento no cadastro"><label className="presence-consent"><input type="checkbox" checked={attendance!==null} onChange={e=>setAttendance(e.target.checked?{...emptyLocation}:null)}/>Configurar local de atendimento agora (opcional)</label>{attendance&&<AttendanceFields location={attendance} catalog={catalog} update={(key,value)=>setAttendance(current=>current?{...current,[key]:value,...(key==='mode'&&value==='home'?{public_address:false}:{})}:current)}/>}<p className="field-help">Você também poderá configurar endereço e equipe na edição do perfil após publicar o perfil.</p></section>}
        </fieldset>
        <div className="registration-actions">
          {step === 3 && <button className="button button--secondary" type="button" disabled={pending} onClick={() => { setError(null); setStep(2); }}><ArrowLeft size={17} aria-hidden="true" />Voltar</button>}
          <button className="button button--primary" type="submit" disabled={pending || catalog.categories.length === 0 || catalog.cities.length === 0}>{pending ? 'Publicando…' : step === 3 ? 'Publicar meu perfil' : 'Continuar'}{step < 3 && <ArrowRight size={17} aria-hidden="true" />}</button>
        </div>
      </form>
      {(businessId || savedId) && <div className="registration-photo-link">
        <strong>Seu perfil</strong><p>A prévia mostra os dados já salvos.</p>
        <div className="registration-preview-actions">
          <Link className="button button--secondary" to={`/conta/profissional/${businessId ?? savedId}/previa`}>Ver prévia do perfil</Link>
          <Link className="button button--secondary" to={`/conta/profissional/${businessId ?? savedId}/editar?secao=conteudo`}>Gerenciar conteúdo</Link>
        </div>
      </div>}

      <p className="registration-assurance"><ShieldCheck size={16} aria-hidden="true" />Ao concluir, seu perfil será publicado e ficará disponível aos clientes.</p>
    </>}
  </div>;
}
