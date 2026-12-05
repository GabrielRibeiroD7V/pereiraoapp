import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PencilLine, Plus, Trash2, Wrench } from 'lucide-react';
import { Modal } from '../components/Modal';
import type { ServiceRow } from '../lib/database.types';
import { invalidatePublicQueries, usePublicQuery } from '../marketplace/usePublicQuery';
import { OfferEditor } from '../offers/OfferEditor';
import { OfferPhoto } from '../offers/OfferPhoto';
import { offerInput } from '../offers/model';
import type { Offer } from '../offers/model';
import { offersError, useOffers } from '../offers/OffersProvider';
import { offerKey } from '../offers/useProfileOffers';
import { ServiceEditor } from '../work/ServiceEditor';
import { WorkFrame } from '../work/WorkFrame';
import { useBusinessWork } from '../work/useBusinessWork';
import type { BusinessWork } from '../work/useBusinessWork';
import type { WorkRepository } from '../work/types';
import { formatPrice, workError } from '../work/validation';

type ManagedService = { source: 'legacy'; row: ServiceRow } | { source: 'offer'; row: Offer };
const normalized = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

export function ServicesPage({ embedded = false, onChanged }: { embedded?: boolean; onChanged?: () => void } = {}) {
  const state = useBusinessWork();
  return <WorkFrame embedded={embedded} title="Meus serviços" state={state}>
    {state.data && state.repository && !state.error && <ManagedServices
      key={`${state.businessId}:${state.data.authUid}`} data={state.data} work={state.repository}
      refreshing={state.loading} refreshWork={state.refresh} onChanged={onChanged} />}
  </WorkFrame>;
}

function PortfolioThumbnail({ path, work, scope }: { path: string; work: WorkRepository; scope: string }) {
  const load = useCallback(() => work.imageUrl(path), [work, path]);
  const state = usePublicQuery(`service-portfolio:${scope}:${path}`, load);
  return state.data && !state.error ? <img src={state.data} alt="Fotografia vinculada do portfólio"
    loading="lazy" decoding="async" referrerPolicy="no-referrer" />
    : state.error ? <span className="field-help">Foto indisponível</span> : null;
}

function ManagedServices({ data, work, refreshing, refreshWork, onChanged }: {
  data: BusinessWork; work: WorkRepository; refreshing: boolean; refreshWork: () => void;
  onChanged?: () => void;
}) {
  const { id: business } = data.business;
  const offers = useOffers(true);
  const [query, setQuery] = useSearchParams();
  const requestedNew = query.get('acao');
  const requestedEdit = query.get('editar');
  const [editor, setEditor] = useState<ManagedService | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ManagedService | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('all');
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (!offers) return null;
    const [catalog, rows] = await Promise.all([
      offers.catalog(),
      offers.listManaged ? offers.listManaged(business, 'service') : offers.list(business, true),
    ]);
    const services = rows.filter(offer => offer.source === 'offer' && offer.kind === 'service' && offer.business_id === business);
    return { catalog, services: [...new Map(services.map(offer => [offerKey(offer), offer])).values()] };
  }, [offers, business]);
  const current = usePublicQuery(`managed-services:${data.authUid}:${business}`, load);
  const modern = current.error ? undefined : current.data;
  const canCreate = !refreshing && !pending && (!offers || !!modern);

  useEffect(() => {
    if (!canCreate || !['novo', 'servico', 'adicionar-servico'].includes(requestedNew ?? '')) return;
    setEditor('new');
    setQuery(previous => {
      const next = new URLSearchParams(previous);
      next.delete('acao');
      return next;
    }, { replace: true });
  }, [canCreate, requestedNew, setQuery]);

  const areas = new Map(modern?.catalog.areas.map(area => [area.id, area.name]));
  const categories = new Map(data.catalog.categories.map(category => [String(category.id), category.name]));
  const all = useMemo(() => {
    const legacyRows = data.services.filter(row => row.business_id === business);
    const items: ManagedService[] = [
      ...[...new Map(legacyRows.map(row => [row.id, row])).values()].map(row => ({ source: 'legacy' as const, row })),
      ...(modern?.services ?? []).map(row => ({ source: 'offer' as const, row })),
    ];
    return items.sort((a, b) => a.row.name.localeCompare(b.row.name, 'pt-BR'));
  }, [data.services, modern?.services, business]);
  function categoryName(service: ManagedService) {
    return service.source === 'legacy' ? categories.get(service.row.category_id) : areas.get(service.row.area_id);
  }
  const term = normalized(filter.trim());
  const visible = all.filter(service =>
    (status === 'all' || service.row.active === (status === 'active')) &&
    (!term || normalized([service.row.name, service.row.description, categoryName(service)].join(' ')).includes(term)),
  );
  const deepLinkTarget = requestedEdit && all.find(item => `${item.source}:${item.row.id}` === requestedEdit);
  useEffect(() => {
    if (!deepLinkTarget) return;
    setEditor(deepLinkTarget);
    setQuery(previous => {
      const next = new URLSearchParams(previous);
      next.delete('editar');
      return next;
    }, { replace: true });
  }, [deepLinkTarget, setQuery]);
  const photos = new Map<string, string>();
  for (const photo of data.photos) {
    if (photo.business_id === business && photo.media_state === 'ready' && photo.service_id && !photos.has(photo.service_id)) {
      photos.set(photo.service_id, photo.storage_path);
    }
  }

  function changed() {
    invalidatePublicQueries();
    refreshWork();
    onChanged?.();
  }

  async function run(service: ManagedService, operation: 'toggle' | 'delete') {
    if (busy.current || refreshing) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      if (service.source === 'legacy') {
        if (operation === 'delete') await work.deleteService(business, service.row.id);
        else await work.setServiceActive(business, service.row.id, !service.row.active);
      } else if (offers) {
        if (operation === 'delete') await offers.remove(business, service.row.id);
        else await offers.save(business, service.row.id, { ...offerInput(service.row), active: !service.row.active });
        current.retry();
      }
      setDeleting(null);
      changed();
    } catch (cause) {
      setError(service.source === 'legacy' ? workError(cause) : offersError(cause));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <div className="managed-services">
    <div className="managed-services__intro">
      <p>Cadastre o que seu negócio oferece e gerencie a disponibilidade.</p>
      <button className="button button--primary" type="button" disabled={!canCreate}
        onClick={() => setEditor('new')}><Plus size={18} aria-hidden="true" />Adicionar serviço</button>
      {offers && <Link className="button button--secondary" to={`/conta/profissional/${business}/ofertas`}>Gerenciar produtos</Link>}
    </div>
    {current.loading && offers && <p role="status">Carregando serviços…</p>}
    {(current.error || (error && !deleting)) && <div role="alert" className="form-error">
      <p>{error && !deleting ? error : 'Não foi possível carregar todos os serviços.'}</p>
      <button className="text-link" type="button" onClick={() => { setError(''); current.retry(); refreshWork(); }}>Atualizar lista</button>
    </div>}
    {all.length > 0 && <div className="managed-services__filters" role="group" aria-label="Filtrar serviços">
      <label className="form-field">Buscar serviço
        <input type="search" value={filter} onChange={event => setFilter(event.target.value)} />
      </label>
      <label className="form-field">Disponibilidade
        <select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">Todos</option><option value="active">Ativos</option><option value="inactive">Inativos</option>
        </select>
      </label>
    </div>}
    {!all.length && !current.error && (!offers || !!modern) && !refreshing && <div className="work-empty">
      <Wrench size={25} aria-hidden="true" /><h2>Nenhum serviço cadastrado</h2>
      <p>Adicione o primeiro serviço para apresentar seu trabalho.</p>
      <button className="button button--secondary" type="button" disabled={!canCreate} onClick={() => setEditor('new')}>Cadastrar primeiro serviço</button>
    </div>}
    {!!all.length && !visible.length && <p role="status">Nenhum serviço corresponde aos filtros.</p>}
    <ul className="managed-services__list" aria-label="Serviços cadastrados">
      {visible.map(service => {
        const row = service.row;
        const path = service.source === 'legacy' ? photos.get(row.id) : service.row.image_path;
        const disabled = pending || refreshing || (service.source === 'offer' && current.loading);
        return <li key={`${service.source}:${row.id}`} className="managed-service">
          <div className="managed-service__main">
            {path && <div className="managed-service__photo">
              {service.source === 'legacy' ? <PortfolioThumbnail path={path} work={work} scope={data.authUid} />
                : <OfferPhoto path={path} privateView alt="Foto do serviço" />}
            </div>}
            <div className="managed-service__copy">
              <h2>{row.name}</h2>
              <span className={`service-status${row.active ? ' is-active' : ''}`}>{row.active ? 'Ativo' : 'Inativo'}</span>
              {categoryName(service) && <p className="field-help">{categoryName(service)}</p>}
              {row.description && <p className="service-description">{row.description}</p>}
              <strong className="service-price">{formatPrice(row.pricing_type, row.price_amount_cents)}</strong>
            </div>
          </div>
          <div className="managed-service__actions">
            <button className="button button--secondary" type="button" aria-label={`Editar serviço ${row.name}`}
              disabled={disabled} onClick={() => setEditor(service)}><PencilLine size={16} aria-hidden="true" />Editar</button>
            <button className="button button--secondary" type="button" aria-label={`${row.active ? 'Desativar' : 'Ativar'} serviço ${row.name}`}
              disabled={disabled} onClick={() => void run(service, 'toggle')}>{row.active ? 'Desativar' : 'Ativar'}</button>
            <button className="button managed-service__delete" type="button" aria-label={`Excluir serviço ${row.name}`}
              disabled={disabled} onClick={() => { setError(''); setDeleting(service); }}><Trash2 size={17} aria-hidden="true" /></button>
          </div>
        </li>;
      })}
    </ul>
    {((editor === 'new' && !offers) || (editor && editor !== 'new' && editor.source === 'legacy')) &&
      <ServiceEditor initial={editor === 'new' ? undefined : editor.row} catalog={data.catalog} onClose={() => setEditor(null)}
        onSave={async (id, input, create) => { await work.saveService(business, id, input, create); changed(); }} />}
    {offers && current.data && (editor === 'new' || editor?.source === 'offer') &&
      <OfferEditor initial={editor === 'new' ? undefined : editor.row} kind="service" catalog={current.data.catalog}
        business={business} repository={offers} onClose={() => setEditor(null)}
        onSaved={() => { current.retry(); refreshWork(); onChanged?.(); }} />}
    {deleting && <Modal title="Excluir serviço?" locked={pending} onClose={() => { setDeleting(null); setError(''); }}>
      <p>Excluir “{deleting.row.name}”? O serviço sairá do perfil e da busca. {deleting.source === 'legacy'
        ? 'As fotografias serão mantidas no portfólio, sem associação a este serviço.' : 'As publicações e fotos serão preservadas.'}</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="work-actions">
        <button className="button button--secondary" type="button" disabled={pending} onClick={() => setDeleting(null)}>Cancelar</button>
        <button className="button button--danger" type="button" disabled={pending} onClick={() => void run(deleting, 'delete')}>{pending ? 'Excluindo…' : 'Confirmar exclusão'}</button>
      </div>
    </Modal>}
  </div>;
}
