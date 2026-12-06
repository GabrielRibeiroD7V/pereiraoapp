import { useSectionAnchor } from "../hooks/useSectionAnchor";
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { PublicImage } from "../marketplace/PublicImage";
import { useWorkContactAccess } from "../posts/WorkContactLinks";
import { ServiceCardActions } from "./ServiceCardActions";
import { useAuth } from "../auth/AuthProvider";
import { useProfessionalRepository } from "../professional/ProfessionalProvider";
import { invalidatePublicQueries, usePublicQuery } from "../marketplace/usePublicQuery";
import { QueryStatus } from "../marketplace/QueryStatus";
import { Modal } from "../components/Modal";
import { formatPrice } from "../work/validation";
import { PageHeader } from "../components/PageHeader";
import { useOffers, offersError } from "./OffersProvider";
import { OfferPhoto } from "./OfferPhoto";
import { OfferEditor } from "./OfferEditor";
import { kindLabel } from "./model";
import type { Offer, OfferKind } from "./model";
import { offerKey } from "./useProfileOffers";
export function OffersSection({
  business,
  kind,
  state,
  items,
  privateView = false,
  manage = false,
}: {
  business: string;
  kind: OfferKind;
  state: { loading: boolean; error?: boolean; retry: () => void };
  items?: Offer[];
  privateView?: boolean;
  manage?: boolean;
}) {
  useSectionAnchor(kind === "service" && !!items);
  const canContact = useWorkContactAccess();
  return (
    <section
      id={kind === "service" ? "servicos" : "produtos"}
      className="public-profile-section"
      aria-label={kind === "service" ? "Serviços" : "Produtos em destaque"}
    >
      <h2>{kind === "service" ? "Serviços" : "Produtos em destaque"}</h2>
      <QueryStatus {...state} />
      {items?.length === 0 && <p>{kind === "service" ? "Nenhum serviço ativo nesta seção." : "Nenhum produto em destaque."}</p>}
      <ul className="offer-list">
        {items?.map((o) => (
          <li key={offerKey(o)} className={kind === 'service' ? 'service-showcase-card' : undefined}>
            <div className="service-card-heading">
            <Link
              to={
                privateView
                  ? `/conta/profissional/${business}/${manage ? "perfil" : "previa"}/ofertas/${o.source}/${o.id}`
                  : `/ofertas/${o.source}/${o.id}`
              }
              className={kind === 'service' ? 'search-result-heading' : undefined}
            >
              {kind === 'service' && !privateView && o.avatar_path && <span className="search-result-avatar">
                <PublicImage businessId={o.business_id} path={o.avatar_path} alt="" avatar defer />
              </span>}
              <h3>{o.name}</h3>
            </Link>
            {kind === 'service' && !privateView && (o.portfolio_path || o.image_path) && <span className="service-card-thumbnail">
              {o.portfolio_path
                ? <PublicImage businessId={o.business_id} path={o.portfolio_path} alt={`Trabalho de ${o.author}`} defer />
                : <OfferPhoto path={o.image_path!} alt={`Trabalho de ${o.author}`} />}
            </span>}
            </div>
            {o.image_path && (kind !== 'service' || privateView) && (
              <OfferPhoto path={o.image_path} privateView={privateView} />
            )}
            {o.description && <p>{o.description}</p>}
            <strong className={kind === 'service' ? `service-card-price${o.pricing_type === 'quote' ? ' service-card-price--quote' : ''}` : undefined}>{formatPrice(o.pricing_type, o.price_amount_cents)}</strong>
            {kind === 'service' && !privateView && <ServiceCardActions name={o.author} profile={`/ofertas/${o.source}/${o.id}`} label="Ver detalhes"
              whatsapp={o.whatsapp} instagram={o.instagram}
              conversation={canContact(o.business_id) ? `/mensagens/iniciar/${o.business_id}` : undefined} />}
          </li>
        ))}
      </ul>
      {manage && <div className="work-actions">
        <Link className="button button--secondary"
          to={`/conta/profissional/${business}/${kind === 'service' ? 'servicos' : 'ofertas'}`}>
          {kind === 'service' ? 'Gerenciar serviços' : 'Gerenciar produtos'}
        </Link>
        {kind === 'service' && <Link className="button button--primary"
          to={`/conta/profissional/${business}/servicos?acao=novo`}>Adicionar serviço</Link>}
      </div>}
    </section>
  );
}
export function OffersPage() {
  const { businessId = '' } = useParams();
  const [query] = useSearchParams();
  const { session } = useAuth();
  if (query.get('acao') === 'servico') {
    return <Navigate replace to={`/conta/profissional/${businessId}/servicos?acao=novo`} />;
  }
  return <ProductsManager key={`${session?.user.id}:${businessId}`} businessId={businessId} />;
}

function ProductsManager({ businessId }: { businessId: string }) {
  const [query, setQuery] = useSearchParams();
  const repository = useOffers(true);
  const professional = useProfessionalRepository();
  const { session } = useAuth();
  const [editor, setEditor] = useState<Offer | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Offer | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const load = useCallback(async () => {
    if (!repository || !professional || !session?.user.id) throw new Error('Gerenciamento indisponível.');
    await professional.getEditable(businessId);
    const [catalog, rows] = await Promise.all([
      repository.catalog(),
      repository.listManaged ? repository.listManaged(businessId, 'product') : repository.list(businessId, true),
    ]);
    return { catalog, items: rows.filter(row => row.kind === 'product' && row.source === 'offer' && row.business_id === businessId) };
  }, [repository, professional, businessId, session?.user.id]);
  const state = usePublicQuery(`managed-products:${session?.user.id}:${businessId}`, load);
  useEffect(() => {
    if (!state.data || state.error || query.get('acao') !== 'produto') return;
    setEditor('new');
    setQuery(previous => {
      const next = new URLSearchParams(previous);
      next.delete('acao');
      return next;
    }, { replace: true });
  }, [query, state.data, state.error, setQuery]);
  async function remove() {
    if (!deleting || !repository || pending) return;
    setPending(true);
    setError('');
    try {
      await repository.remove(businessId, deleting.id);
      invalidatePublicQueries();
      setDeleting(null);
      state.retry();
    } catch (cause) { setError(offersError(cause)); }
    finally { setPending(false); }
  }
  return <div className="work-page">
    <Link className="back-link" to={`/conta/profissional/${businessId}/perfil`}>Voltar ao perfil</Link>
    <PageHeader title="Meus produtos" />
    <QueryStatus {...state} />
    {state.data && !state.error && repository && <>
      <div className="work-toolbar">
        <button className="button button--primary" type="button" onClick={() => setEditor('new')}>Adicionar produto</button>
        <Link className="button button--secondary" to={`/conta/profissional/${businessId}/servicos`}>Meus serviços</Link>
      </div>
      <p className="field-help">Você pode destacar até cinco produtos no perfil publicado. Os demais produtos ativos aparecem na busca.</p>
      {!state.data.items.length && <p>Nenhum produto cadastrado.</p>}
      <ul className="offer-list">
        {state.data.items.map(product => <li key={product.id}>
          <h3>{product.name}</h3>
          <p>{product.active ? 'Ativo' : 'Inativo'}{product.featured ? ' · Em destaque' : ''}</p>
          <p>{product.description}</p>
          <strong>{formatPrice(product.pricing_type, product.price_amount_cents)}</strong>
          {product.image_path && <OfferPhoto path={product.image_path} privateView />}
          <div className="work-actions">
            <button className="button button--secondary" type="button" onClick={() => setEditor(product)}>Editar</button>
            <button className="text-link" type="button" onClick={() => { setError(''); setDeleting(product); }}>Excluir produto</button>
          </div>
        </li>)}
      </ul>
      {editor && <OfferEditor initial={editor === 'new' ? undefined : editor} kind="product" catalog={state.data.catalog}
        business={businessId} repository={repository} onSaved={state.retry} onClose={() => setEditor(null)} />}
      {deleting && <Modal title="Excluir produto?" locked={pending} onClose={() => setDeleting(null)}>
        <p>O produto “{deleting.name}” sairá do perfil e da busca. As fotografias e publicações serão mantidas.</p>
        {error && <p role="alert">{error}</p>}
        <div className="work-actions">
          <button className="button button--secondary" type="button" disabled={pending} onClick={() => setDeleting(null)}>Cancelar</button>
          <button className="button button--danger" type="button" disabled={pending} onClick={() => void remove()}>Confirmar exclusão</button>
        </div>
      </Modal>}
    </>}
  </div>;
}
export function OfferPage({
  privateView = false,
  readOnly = false,
}: {
  privateView?: boolean;
  readOnly?: boolean;
}) {
  const { offerId = "", source = "", businessId = "" } = useParams(),
    repository = useOffers(privateView),
    professional = useProfessionalRepository(),
    { session } = useAuth();
  const load = useCallback(async () => {
    if (!repository) return null;
    if (!privateView) return repository.get(offerId, source);
    if (!professional) return null;
    await professional.getEditable(businessId);
    return (
      (await repository.list(businessId, true)).find(
        (o) => o.id === offerId && o.source === source,
      ) ?? null
    );
  }, [offerId, source, repository, privateView, professional, businessId]);
  const state = usePublicQuery(`offer:${source}:${offerId}`, load);
  const offer = state.data;
  const [ownership, setOwnership] = useState<{
    uid: string;
    business: string;
  } | null>(null);
  useEffect(() => {
    let live = true;
    if (!offer || !session || !professional) return;
    void professional
      .listMine()
      .then((rows) => {
        if (live && rows.some((b) => b.id === offer.business_id))
          setOwnership({ uid: session.user.id, business: offer.business_id });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [offer?.business_id, session?.user.id, professional]);
  const mine = !!(
    session &&
    offer &&
    ownership?.uid === session.user.id &&
    ownership.business === offer.business_id
  );
  return (
    <div className="public-profile offer-detail">
      <Link
        className="back-link"
        to={
          privateView
            ? `/conta/profissional/${businessId}/${readOnly ? "previa" : "perfil"}`
            : "/buscar"
        }
      >
        Voltar
      </Link>
      <QueryStatus {...state} />
      {offer ? (
        <article>
          <p className="offer-kind">{kindLabel[offer.kind]}</p>
          <PageHeader title={offer.name} />
          <Link
            to={
              privateView
                ? `/conta/profissional/${businessId}/${readOnly ? "previa" : "perfil"}`
                : `/prestadores/${offer.slug}`
            }
          >
            {offer.author}
          </Link>
          {offer.image_path && (
            <OfferPhoto path={offer.image_path} privateView={privateView} />
          )}
          {!privateView && offer.portfolio_path && <div className="offer-image-preview">
            <PublicImage businessId={offer.business_id} path={offer.portfolio_path} alt={`Trabalho de ${offer.author}`} />
          </div>}
          <p className="post-full-description">
            {offer.description || "Descrição não informada."}
          </p>
          <strong>
            {formatPrice(offer.pricing_type, offer.price_amount_cents)}
          </strong>
          {offer.kind === "product" && (
            <p>
              Produto em vitrine. Combine os detalhes diretamente com o
              responsável.
            </p>
          )}
          <div className="work-actions">
            {!readOnly && (mine || privateView) ? (
              <Link
                className="button button--secondary"
                to={offer.kind === 'service'
                  ? `/conta/profissional/${offer.business_id}/servicos?${new URLSearchParams({ editar: offerKey(offer) })}`
                  : `/conta/profissional/${offer.business_id}/ofertas`}
              >
                {offer.kind === "service" ? "Editar serviço" : "Gerenciar produtos"}
              </Link>
            ) : (
              !privateView &&
              !readOnly && (
                <Link
                  className="button button--primary"
                  to={`/mensagens/iniciar/${offer.business_id}`}
                >
                  Conversar / Solicitar orçamento
                </Link>
              )
            )}
          </div>
        </article>
      ) : (
        !state.loading && !state.error && <p>Oferta indisponível ou privada.</p>
      )}
    </div>
  );
}
