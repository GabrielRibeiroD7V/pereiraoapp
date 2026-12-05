import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import { useEffect, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import { optimizeImage } from "../work/images";
import { ServiceFields } from "../work/ServiceFields";
import { OfferPhoto } from "./OfferPhoto";
import { priceInCents } from "../work/validation";
import { emptyOffer, kindLabel, offerInput } from "./model";
import type { Offer, OfferCatalog, OfferKind, OffersRepository } from "./model";
import { offersError } from "./OffersProvider";
export function OfferEditor({
  initial,
  kind,
  catalog,
  business,
  repository,
  onSaved,
  onClose,
}: {
  initial?: Offer;
  kind: OfferKind;
  catalog: OfferCatalog;
  business: string;
  repository: OffersRepository;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [id] = useState(() => initial?.id ?? crypto.randomUUID()),
    [input, setInput] = useState(() =>
      initial ? offerInput(initial) : { ...emptyOffer(kind), active: true },
    );
  const [image, setImage] = useState<Blob | null>(null),
    [imageId, setImageId] = useState(""),
    [url, setUrl] = useState(""),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [preparing, setPreparing] = useState(false),
    [retryImage, setRetryImage] = useState(false);
  const saved = useRef<Offer | null>(initial ?? null),
    busy = useRef(false),
    fileInput = useRef<HTMLInputElement>(null),
    generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!image) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(image);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image]);
  async function choose(file?: File) {
    if (!file) return;
    const current = ++generation.current;
    setPreparing(true);
    setError("");
    try {
      const blob = await optimizeImage(file);
      if (current === generation.current) {
        setImage(blob);
        setImageId(crypto.randomUUID());
      }
    } catch (e) {
      if (current === generation.current) setError(offersError(e));
    } finally {
      if (current === generation.current) setPreparing(false);
    }
  }
  async function save() {
    if (busy.current || preparing) return;
    if (
      input.name.trim().length < 2 ||
      input.name.trim().length > 120 ||
      !catalog.areas.some(area => area.id === input.areaId) ||
      input.description.length > 2000
    ) {
      setError(
        "Informe um nome de 2 a 120 caracteres, uma categoria disponível e uma descrição de até 2000 caracteres.",
      );
      return;
    }
    if (
      input.pricingType !== "quote" &&
      (priceInCents(input.price) ?? 0) <= 0
    ) {
      setError("Informe um valor maior que zero, ou escolha Sob orçamento.");
      return;
    }
    busy.current = true;
    setPending(true);
    setError("");
    try {
      if (!retryImage) {
        const row = await repository.save(business, id, {
          ...input,
          expectedUpdatedAt: saved.current?.updated_at,
        });
        saved.current = row;
      }
      if (image) {
        try {
          await repository.upload(business, id, imageId, image);
        } catch (e) {
          invalidatePublicQueries();
          onSaved();
          setRetryImage(true);
          setError(
            "Dados salvos. A foto ainda não foi confirmada e a anterior foi preservada. Tente enviar a foto novamente. " +
              offersError(e),
          );
          return;
        }
      }
      invalidatePublicQueries();
      onSaved();
      onClose();
    } catch (e) {
      setError(offersError(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  const activities = catalog.activities.filter(
    (a) =>
      (a.kind === "both" || a.kind === kind) &&
      catalog.links.some(
        (l) => l.area_id === input.areaId && l.activity_id === a.id,
      ),
  );
  return (
    <Modal
      title={`${initial ? "Editar" : "Adicionar"} ${kindLabel[kind].toLowerCase()}`}
      onClose={onClose}
      locked={pending || preparing}
    >
      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset
          className="work-fields"
          disabled={pending || preparing || retryImage}
        >
          <ServiceFields values={input} onChange={patch => setInput(current => ({ ...current, ...patch }))}
            category={input.areaId} categories={catalog.areas} product={kind === "product"}
            onCategoryChange={areaId => setInput(current => ({ ...current, areaId, activityIds: [] }))}
            afterCategory={activities.length > 0 ? <details>
            <summary>
              Subcategorias{input.activityIds.length ? ' (' + input.activityIds.length + ')' : ' (opcional)'}
            </summary>
            <div className="offer-activity-options">
              {activities.map((a) => (
                <label key={a.id}>
                  <input
                    type="checkbox"
                    checked={input.activityIds.includes(a.id)}
                    onChange={(e) =>
                      setInput({
                        ...input,
                        activityIds: e.target.checked
                          ? [...input.activityIds, a.id]
                          : input.activityIds.filter((id) => id !== a.id),
                      })
                    }
                  />
                  {a.name}
                </label>
              ))}
            </div>
          </details> : undefined}
          />
          {kind === "product" && (
            <>
              <label className="work-checkbox">
                <input
                  type="checkbox"
                  checked={input.featured}
                  onChange={(e) =>
                    setInput({ ...input, featured: e.target.checked })
                  }
                />
                Produto em destaque (até cinco)
              </label>
              <p className="field-help">
                Vitrine para contato. Sem carrinho, estoque ou pagamento.
              </p>
            </>
          )}
          <input
            hidden
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="button button--secondary"
            onClick={() => fileInput.current?.click()}
          >
            {image || initial?.image_path ? "Escolher outra foto" : "Adicionar foto"}
          </button>
          {!url && initial?.image_path && <OfferPhoto path={initial.image_path} privateView alt="Foto atual" />}
          {url && (
            <figure className="offer-image-preview">
              <img src={url} alt="Prévia da foto selecionada" />
              <figcaption>
                A foto só será enviada após confirmar o salvamento.
              </figcaption>
            </figure>
          )}
          <p className="field-help">
            Somente itens ativos podem aparecer no perfil publicado.
          </p>
        </fieldset>
        {preparing && <p role="status">Preparando foto…</p>}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="work-actions">
          <button
            type="button"
            className="button button--secondary"
            disabled={pending || preparing}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            className="button button--primary"
            disabled={pending || preparing}
          >
            {pending
              ? "Salvando…"
              : retryImage ? "Tentar enviar a foto"
                : initial || !input.active
                  ? (kind === "service" ? "Salvar serviço" : "Salvar alterações")
                  : kind === "service" ? "Publicar serviço" : "Publicar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
