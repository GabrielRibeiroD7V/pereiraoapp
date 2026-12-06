import { useWorkRepository } from '../work/WorkProvider';
import { ProfilePhotoPicker } from '../work/ProfilePhotoPicker';
import { effectiveAvatarPath } from '../lib/mediaPath';
import{HoursFields}from'../hours/WorkingHours';
import{useHoursRepository}from'../hours/HoursProvider';
import{emptyHours,validateHours}from'../hours/model';
import {AttendanceFields} from '../businessPresence/AttendanceFields';
import {usePresenceSource} from '../businessPresence/PresenceProvider';
import {emptyLocation,locationError} from '../businessPresence/model';
import type {Location} from '../businessPresence/model';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { clearCheckpoint, readCheckpoint, writeCheckpoint } from '../professional/checkpoint';
import type { Checkpoint } from '../professional/checkpoint';
import { ArrowLeft, ArrowRight, Building2, ShieldCheck, UserRound } from 'lucide-react';
import { SpecialtyPicker } from '../specialties/SpecialtyPicker';
import type { CategoryId } from '../types/domain';
import { CitySelect } from '../locations/CitySelect';
import { ServiceAreaPicker } from '../locations/ServiceAreaPicker';
import { StepProgress } from '../components/StepProgress';

const steps = ['Perfil e cidades', 'Contatos e publicação'];
// O backup da conta mantém os identificadores antigos. As etapas 1 e 2
// anteriores são recuperadas na primeira tela atual.
const identityStep = 2;
const publicationStep = 3;
type RegistrationStep = typeof identityStep | typeof publicationStep;
export function ProfessionalRegistrationPage() {
  const repository = useProfessionalRepository();
  const workRepository = useWorkRepository();
  const [photoPath, setPhotoPath] = useState<string | null>(null);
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
  const [step, setStep] = useState<RegistrationStep>(identityStep);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const checkpoint = useRef<Checkpoint | null>(null);
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const formError = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let live = true;
    setLoading(true); setError(null); setCatalog(null);
    if (!repository) { setLoading(false); return; }
    async function load() {
      const [values, backup] = await Promise.all([
        repository!.getCatalog(),
        uid && backupRepository ? backupRepository.read(uid) : null,
      ]);
      const localCheckpoint = businessId ? null : readCheckpoint(uid);
      const saved = localCheckpoint?.businessId ? localCheckpoint : backup?.checkpoint ?? localCheckpoint;
      const id = businessId ?? saved?.businessId;
      const existing = id ? await repository!.getEditable(id) : null;
      if (!live) return;
      if (!businessId && existing?.business.status === 'published' && id) {
        clearCheckpoint(uid);
        void finish().catch(() => {});
        navigate(`/conta/profissional/${id}/perfil`, { replace: true });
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
      const nextStep = backup?.step === publicationStep && !validateRegistration(nextInput, values, identityStep)
        ? publicationStep : identityStep;
      const nextAttendance = backup?.attendance ?? null;
      const nextPresentation = backup?.presentation ?? emptyPresentation;
      initialize({ input: nextInput, step: nextStep, hours: nextHours, attendance: nextAttendance,
        presentation: nextPresentation, presentationDirty: presentationDirty.current, checkpoint: saved }, !!backup);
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
    void load().catch((cause: unknown) => {
      if (live) setError(cause instanceof TypeError
        ? 'Não foi possível carregar o cadastro. Confira sua conexão e tente novamente.'
        : professionalError(cause));
    })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [repository, hoursRepository, presentationRepository, businessId, uid, backupRepository, initialize, finish, navigate, loadAttempt]);
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => { if (error) formError.current?.focus(); }, [error]);
  useEffect(() => {
    if (loading || catalog || !error) return;
    const retryAfterReconnect = () => setLoadAttempt(attempt => attempt + 1);
    window.addEventListener('online', retryAfterReconnect);
    return () => window.removeEventListener('online', retryAfterReconnect);
  }, [catalog, error, loading]);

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
  const snapshot = useMemo<RegistrationBackup | null>(() => !catalog || loading || !backupRepository ? null : {
    input, step, hours, attendance, presentation, presentationDirty: presentationDirty.current, checkpoint: checkpoint.current,
  }, [catalog, loading, backupRepository, input, step, hours, attendance, presentation, savedId]);
  useRegistrationBackupAutosave(snapshot, persist, hasUnsavedChanges);
  async function ensureProfile(): Promise<string> {
    const existingId = businessId ?? savedId ?? checkpoint.current?.businessId;
    if (existingId) return existingId;
    if (!repository) throw Error('Cadastro indisponível.');
    const attempt = checkpoint.current ?? { slug: createRegistrationSlug(input.name) };
    checkpoint.current = attempt;
    if (!businessId) writeCheckpoint(uid, attempt);
    if (snapshot) persist({ ...snapshot, checkpoint: attempt });
    try {
      const id = await repository.createDraft(normalizeRegistration(input), attempt.slug);
      setSavedId(id);
      checkpoint.current = { ...attempt, businessId: id };
      writeCheckpoint(uid, checkpoint.current);
      if (snapshot) persist({ ...snapshot, checkpoint: checkpoint.current });
      return id;
    } catch (cause) {
      if (cause && typeof cause === 'object' && 'code' in cause && cause.code === '23505') {
        checkpoint.current = null;
        clearCheckpoint(uid);
        if (snapshot) persist({ ...snapshot, checkpoint: null });
      }
      throw cause;
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog || !repository || submitting.current) return;
    const message = validateRegistration(input, catalog, step);
    if (message) { setError(message); return; }
    const attendanceError = attendance && locationError(attendance, catalog.cities.find(city => city.id === attendance.city_id)?.state_code);
    if (step === publicationStep && attendanceError) { setError(attendanceError); return; }
    if (step === identityStep) {
      if (snapshot) persist({ ...snapshot, step: publicationStep });
      setStep(publicationStep);
      return;
    }
    if (!normalizeRegistration(input).whatsapp) { setError('Informe o WhatsApp antes de publicar.'); return; }
    const presentationError = validatePresentation(presentation);
    if (presentationError) { setError(presentationError); return; }
    if (!repository.publication) { setError('Publicação indisponível. Tente novamente.'); return; }
    const hoursError=validateHours(hours);if(hoursError){setError(hoursError);return;}
    submitting.current = true; setPending(true); setError(null);
    if (snapshot) persist(snapshot);
    const normalized = normalizeRegistration(input);
    let savingHours=false;
    try {
      const id = await ensureProfile();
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
      if (!businessId || readCheckpoint(uid)?.businessId === id) clearCheckpoint(uid);
      void finish().catch(() => {});
      navigate(`/conta/profissional/${id}/perfil`, { replace: true, state: { published: true, businessId: id } });
    } catch (cause) {
      setError(savingHours?'Os dados do perfil foram preservados, mas não foi possível confirmar os horários. Recarregue o cadastro salvo antes de tentar novamente.':professionalError(cause));
    } finally { submitting.current = false; setPending(false); }
  }

  const cities = catalog?.cities.map(city => ({ id: city.id, name: city.name, stateCode: city.state_code })) ?? [];
  const review = step === publicationStep;
  const profileId = businessId ?? savedId;
  const pickerReady = Boolean(profileId || (catalog && !validateRegistration(input, catalog, identityStep)));

  return <div className="registration-page">
    <Link className="back-link" to="/conta" state={{ businessId: profileId }}>
      <ArrowLeft size={17} aria-hidden="true" />Conta
    </Link>
    <PageHeader title={businessId ? 'Editar perfil profissional' : 'Anunciar meus serviços'} />
    {loading && <p role="status">Carregando informações do cadastro…</p>}
    {!repository && <p role="status" className="form-notice">O cadastro ainda está sendo preparado. Continue explorando o PEREIRÃO.</p>}
    {!catalog && error && <p role="alert" className="form-error">{error}</p>}
    {!loading && !catalog && repository && error && <button type="button" className="button button--secondary" onClick={() => setLoadAttempt(attempt => attempt + 1)}>Tentar carregar novamente</button>}
    {restored && <p className="form-notice">Seu progresso foi recuperado.</p>}
    {catalog && backupRepository && <p role="status" className="field-help registration-save-status">{
      backupStatus === 'error' ? 'Progresso ainda não salvo. Ao reconectar, tentaremos novamente. ' : backupStatus === 'saving'
        ? 'Salvando progresso…' : backupStatus === 'saved' ? 'Progresso salvo na sua conta.' : 'Seu progresso é salvo automaticamente na sua conta.'
    }{backupStatus === 'error' && snapshot && <button type="button" className="text-link" onClick={() => persist(snapshot)}>Tentar salvar agora</button>}</p>}
    {catalog && <>
      {(catalog.categories.length === 0 || catalog.cities.length === 0) && <p role="status" className="form-notice">Ainda não há cidade ou categoria disponível para concluir o cadastro.</p>}
      <StepProgress labels={steps} step={review ? 2 : 1} />
      <h2 ref={heading} tabIndex={-1} className="registration-title">
        {review ? 'Confira seu perfil antes de publicar' : 'Configure seu perfil profissional'}
      </h2>
      <form className="auth-form" onSubmit={submit} aria-busy={pending}>
        <fieldset disabled={pending} className="registration-fields">
          {workRepository && <section aria-label="Foto principal" className="registration-photo">
            <div>
              <h3>Foto ou logo</h3>
              <p id="registration-photo-help" className="field-help">{pickerReady
                ? 'Opcional. A foto fica privada até a publicação.'
                : 'Opcional. Preencha nome, categoria e cidade para enviar.'}</p>
            </div>
            <fieldset className="profile-photo-controls" disabled={!pickerReady} aria-describedby="registration-photo-help">
              <legend className="visually-hidden">Foto do perfil</legend>
              <ProfilePhotoPicker businessId={profileId ?? undefined} resolveBusinessId={ensureProfile}
                path={photoPath} repository={workRepository} onSaved={setPhotoPath}
                actionLabel={photoPath ? 'Trocar foto ou logo' : 'Adicionar foto ou logo'} />
            </fieldset>
          </section>}
          {!review && <>
            <fieldset className="provider-choice"><legend>Tipo de perfil</legend>
              <label className={input.type === 'autonomo' ? 'is-selected' : ''}>
                <input aria-label="Profissional autônomo" type="radio" name="provider_type" value="autonomo" checked={input.type === 'autonomo'} onChange={() => change('type', 'autonomo')} />
                <UserRound size={18} aria-hidden="true" /><span>Profissional autônomo</span>
              </label>
              <label className={input.type === 'empresa' ? 'is-selected' : ''}>
                <input aria-label="Empresa" type="radio" name="provider_type" value="empresa" checked={input.type === 'empresa'} onChange={() => change('type', 'empresa')} />
                <Building2 size={18} aria-hidden="true" /><span>Empresa</span>
              </label>
            </fieldset>
            <FormField id="business-name" label={input.type === 'empresa' ? 'Nome da empresa' : 'Nome profissional'} value={input.name} onChange={(event) => change('name', event.target.value)} maxLength={120} required />
            <label className="form-field" htmlFor="business-category">
              <span>Categoria principal</span>
              <select id="business-category" value={input.categoryId} onChange={(event) => choosePrimary(event.target.value as CategoryId)} required>
                <option value="" disabled>Selecione a categoria</option>
                {catalog.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            {catalog.specialtiesAvailable === false ? <p className="field-help">As especialidades adicionais aguardam uma atualização do banco. Sua categoria principal continua disponível.</p> : <SpecialtyPicker categories={catalog.categories} primaryId={input.categoryId} selected={input.additionalCategoryIds} onChange={ids => change('additionalCategoryIds', ids)} />}
            <div className="form-field">
              <label htmlFor="business-description">Descrição</label>
              <textarea id="business-description" value={input.description} placeholder="Ex.: Instalação e manutenção de ar-condicionado." maxLength={3000} rows={3} onChange={(event) => change('description', event.target.value)} />
            </div>
            <CitySelect id="business-city" label="Cidade" cities={cities} value={input.cityId} required onChange={value => change('cityId', value)} />
            <p className="field-help">Escolha a cidade principal onde você atende. Adicione outras cidades somente se você trabalhar nelas.</p>
            <ServiceAreaPicker cities={cities} originId={input.cityId} selectedIds={input.areaCityIds} onChange={ids => change('areaCityIds', ids)} />
          </>}
          {review && <>
            <div className="registration-contact">
              <FormField id="business-whatsapp" label="WhatsApp" type="tel" autoComplete="tel" placeholder={catalog.cities.find(city => city.id === input.cityId)?.state_code === 'PY' ? '+595 + número' : '+55 + DDD + número'} value={input.whatsapp} maxLength={24} onChange={(event) => change('whatsapp', event.target.value)} />
              <FormField id="business-instagram" label="Instagram (opcional)" placeholder="usuario" value={input.instagram} maxLength={31} onChange={(event) => change('instagram', event.target.value)} />
            </div>
            <p className="field-help">Informe o WhatsApp para publicar seu perfil.</p>
            <details className="registration-hours"><summary>Horários de atendimento (opcional)</summary><p className="field-help">Empresas e autônomos podem informar os horários. Sem preencher, o perfil mostra “Horário não informado”.</p><HoursFields value={hours} onChange={setHours} disabled={!hoursAvailable}/>{!hoursAvailable&&<p className="field-help">{hoursLoadError?'Horários indisponíveis agora. O perfil pode ser salvo sem alterar horários existentes.':'Horários aguardam ativação. Você pode continuar o cadastro.'}</p>}</details>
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
          {review && presentationRepository && <details className="registration-hours">
            <summary>Apresentação profissional (opcional)</summary>
            <PresentationFields input={presentation} company={input.type === 'empresa'} onChange={(key, value) => {
              presentationDirty.current = true;
              setPresentation(current => ({ ...current, [key]: value }));
              setError(null);
            }} />
          </details>}
          {review&&<section aria-label="Local de atendimento no cadastro"><h2>Local de atendimento</h2><label className="presence-consent"><input type="checkbox" checked={attendance!==null} onChange={e=>setAttendance(e.target.checked?{...emptyLocation}:null)}/>Configurar local de atendimento agora (opcional)</label>{attendance&&<AttendanceFields location={attendance} catalog={catalog} onChange={setAttendance}/>}<p className="field-help">Você também poderá configurar endereço e equipe na edição do perfil após publicar o perfil.</p></section>}
        </fieldset>
        {error && <p ref={formError} tabIndex={-1} role="alert" className="form-error">{error}</p>}
        <div className="registration-actions">
          {review && <button type="button" className="button button--secondary" disabled={pending} onClick={() => { setError(null); setStep(identityStep); }}>
            <ArrowLeft size={17} aria-hidden="true" />Voltar
          </button>}
          <button type="submit" className="button button--primary" disabled={pending || !catalog.categories.length || !catalog.cities.length}>
            {pending ? 'Publicando…' : review ? 'Publicar meu perfil' : 'Continuar'}
            {!review && <ArrowRight size={17} aria-hidden="true" />}
          </button>
        </div>
      </form>
      {profileId && <details className="registration-hours registration-draft-actions">
        <summary>Ações do rascunho</summary>
        <div className="registration-preview-actions">
          <Link className="button button--secondary" to={`/conta/profissional/${profileId}/previa`}>Ver prévia do perfil</Link>
          <Link className="button button--secondary" to={`/conta/profissional/${profileId}/editar?secao=conteudo`}>Gerenciar conteúdo</Link>
        </div>
      </details>}
    </>}
  </div>;
}
