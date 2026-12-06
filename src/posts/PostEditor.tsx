import { PostContent } from "./PostContent";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Modal } from "../components/Modal";
import { usePosts } from "./PostsProvider";
import { ManagedPhoto } from "./ManagedPhoto";
import { PublicationServiceFields, emptyPublicationService, publicationServiceError } from "../work/PublicationServiceFields";
import { publishWorkService } from "../work/publishWorkService";
import { invalidatePublicQueries } from "../marketplace/usePublicQuery";
import { optimizeImage } from "../work/images";
import { postError, validatePost } from "./validation";
import type { ManagedPost, PostInput, PostPhoto } from "./types";
type LocalPhoto = PostPhoto & { blob?: Blob; preview?: string };
export function PostEditor({
  businessId,
  businessName,
  initial,
  initialFiles = [],
  initialPhotos = [],
  initialDescription = "",
  onClose,
  onSave,
}: {
  businessId: string;
  businessName?: string;
  initial?: ManagedPost;
  initialFiles?: File[];
  initialPhotos?: PostPhoto[];
  initialDescription?: string;
  onClose: () => void;
  onSave: (id: string, input: PostInput) => Promise<void>;
}) {
  const { managed } = usePosts();
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const [serviceId] = useState(() => crypto.randomUUID());
  const [creatingService, setCreatingService] = useState(false);
  const [service, setService] = useState(emptyPublicationService);
  const [photos, setPhotos] = useState<LocalPhoto[]>(
      initial?.images ?? initialPhotos,
    ),
    [title, setTitle] = useState(initial?.title ?? ""),
    [description, setDescription] = useState(
      initial?.description ?? initialDescription,
    );
  const [step, setStep] = useState<"photos" | "details">(
      initial ? "details" : "photos",
    ),
    [preparing, setPreparing] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [attempted, setAttempted] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null),
    replacement = useRef<string | null>(null),
    busy = useRef(false),
    generation = useRef(0),
    urls = useRef<string[]>([]);
  useEffect(() => () => {
    generation.current++;
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
  }, []);
  async function prepare(files: File[], replaceId: string | null = null) {
    if (!files.length) return;
    if (files.length + (replaceId ? photos.length - 1 : photos.length) > 6) {
      setError("Escolha no máximo seis fotos por publicação.");
      return;
    }
    const token = ++generation.current;
    setPreparing(true);
    setError("");
    try {
      const prepared: LocalPhoto[] = [];
      for (const file of files) {
        const blob = await optimizeImage(file);
        if (token !== generation.current) return;
        const photoId = replaceId ?? crypto.randomUUID(),
          url = URL.createObjectURL(blob);
        urls.current.push(url);
        prepared.push({
          id: photoId,
          path: `${businessId}/posts/${photoId}.webp`,
          caption: null,
          kind: "post",
          mediaState: "pending",
          blob,
          preview: url,
        });
      }
      if (token === generation.current)
        setPhotos((old) =>
          replaceId
            ? old.map((p) => (p.id === replaceId ? prepared[0]! : p))
            : [...old, ...prepared],
        );
    } catch (cause) {
      if (token === generation.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Não foi possível preparar a foto.",
        );
    } finally {
      if (token === generation.current) setPreparing(false);
    }
  }
  useEffect(() => {
    if (initialFiles.length) void prepare(initialFiles);
  }, []);
  function choose(replaceId: string | null = null) {
    replacement.current = replaceId;
    if (fileInput.current) {
      fileInput.current.value = "";
      fileInput.current.click();
    }
  }
  function move(index: number, by: number) {
    setPhotos((old) => {
      const next = [...old],
        target = index + by;
      if (target < 0 || target >= next.length) return old;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || preparing) return;
    const input: PostInput = { title, description, photos };
    const issue = validatePost(input) || (creatingService ? publicationServiceError(service) : null);
    if (issue) {
      setError(issue);
      return;
    }
    if (!photos.length) {
      setError("Escolha pelo menos uma fotografia.");
      setStep("photos");
      return;
    }
    if (photos.some((p) => p.blob) && !managed?.uploadPostPhoto) {
      setError(
        "O envio de fotos está indisponível. Verifique a conexão e tente novamente.",
      );
      return;
    }
    if (photos.some((p) => p.mediaState === "pending" && !p.blob)) {
      setError(
        "Reescolha o arquivo original da foto pendente para recuperar o envio.",
      );
      setStep("photos");
      return;
    }
    busy.current = true;
    setPending(true);
    setAttempted(true);
    setError("");
    try {
      for (const p of photos) {
        if (p.blob && p.mediaState !== "ready") {
          await managed!.uploadPostPhoto!(businessId, id, p.id, p.blob, input);
          p.mediaState = "ready";
        }
      }
      await onSave(id, {
        ...input,
        photos: photos.map(({ blob, preview, ...p }) => p),
      });
      if (creatingService) {
        await publishWorkService(businessId, id, serviceId, service, 'post');
        invalidatePublicQueries();
      }
      onClose();
    } catch (cause) {
      setError(
        `${postError(cause)} A composição permanece aberta; tente publicar novamente sem escolher as mesmas fotos outra vez.`,
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <Modal
      title={initial ? "Editar publicação" : "Nova publicação"}
      onClose={onClose}
      locked={pending}
    >
      <form className="post-composer" data-step={step} onSubmit={submit}>
        <p className="field-help">
          {step === "photos" ? "1. Fotos" : "2. Descrição e prévia"} · até seis
          imagens. Foto principal e portfólio não serão alterados.
        </p>
        <input
          ref={fileInput}
          type="file"
          hidden
          multiple
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          aria-label="Fotos da publicação"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            void prepare(
              replacement.current ? files.slice(0, 1) : files,
              replacement.current,
            );
          }}
        />
        <div className="post-composer__photo-toolbar">
          {" "}
          <button
            type="button"
            className="button button--secondary post-add-photos"
            disabled={pending || preparing || photos.length >= 6}
            onClick={() => choose()}
          >
            {preparing
              ? "Preparando fotos…"
              : photos.length
                ? "Adicionar outras fotos"
                : "Escolher uma ou até seis fotos"}
          </button>
          <span>{photos.length} de 6 fotos selecionadas</span>
          <p className="field-help">
            No seletor do aparelho, selecione uma ou várias fotos. Você controla
            quais arquivos o site recebe.
          </p>
        </div>
        {step === "photos" ? (
          <>
            <div className="post-composer__photos">
              {photos.map((p, index) => (
                <figure key={p.id}>
                  {p.preview ? (
                    <img src={p.preview} alt={`Prévia da foto ${index + 1}`} />
                  ) : p.mediaState === "pending" ? (
                    <p>Envio pendente: reescolha o arquivo original.</p>
                  ) : (
                    <ManagedPhoto businessId={businessId} photo={p} />
                  )}
                  <figcaption>Foto {index + 1}</figcaption>
                  <div className="post-composer__photo-actions">
                    <button
                      type="button"
                      disabled={pending || preparing || index === 0}
                      aria-label={`Mover imagem ${index + 1} para antes`}
                      onClick={() => move(index, -1)}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      disabled={
                        pending || preparing || index === photos.length - 1
                      }
                      aria-label={`Mover imagem ${index + 1} para depois`}
                      onClick={() => move(index, 1)}
                    >
                      →
                    </button>
                    <button
                      type="button"
                      disabled={pending || preparing}
                      aria-label={`Remover imagem ${index + 1} da seleção`}
                      onClick={() =>
                        setPhotos((old) =>
                          old.filter((item) => item.id !== p.id),
                        )
                      }
                    >
                      Remover
                    </button>
                    {p.mediaState === "pending" && !p.blob && (
                      <button type="button" onClick={() => choose(p.id)}>
                        Reescolher arquivo
                      </button>
                    )}
                  </div>
                </figure>
              ))}
            </div>
            <p className="field-help">
              JPEG, PNG, WebP ou HEIC, até 10 MB por arquivo antes da preparação.
              Se o aparelho não abrir uma foto HEIC, envie uma cópia em JPEG.
            </p>
          </>
        ) : (
          <>
            <div className="form-field">
              <label htmlFor="post-description">
                Legenda ou descrição da publicação
              </label>
              <textarea
                id="post-description"
                value={description}
                maxLength={3000}
                rows={3}
                disabled={pending}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="post-title">Título do trabalho</label>
              <input
                id="post-title"
                value={title}
                maxLength={120}
                minLength={2}
                required
                disabled={pending}
                onChange={(e) => setTitle(e.target.value)}
              />
              <p className="field-help">
                Título obrigatório no modelo atual; não é sua bio.
              </p>
            </div>
            {!initial && <div className="form-field">
              <label>
                <input type="checkbox" checked={creatingService} disabled={pending}
                  onChange={event => setCreatingService(event.target.checked)} /> Publicar também como serviço
              </label>
            </div>}
            {creatingService && <PublicationServiceFields value={service} onChange={setService} disabled={pending} />}
            <section
              className="post-composer__preview"
              aria-label="Prévia da publicação"
            >
              <h3>Prévia no perfil e em Trabalhos recentes</h3>
              <PostContent carouselLabel="Todas as fotos da prévia" author={businessName ?? 'Perfil do negócio'} title={title || 'Título da publicação'} description={description || 'Sua legenda aparecerá aqui.'} visibility={initial ? "Prévia das alterações." : "Sua publicação ficará visível após confirmar."}
                images={photos.map((photo,i)=>({id:photo.id,content:photo.preview ? <img src={photo.preview} alt={`Prévia da foto ${i+1}`}/> : photo.mediaState==='pending' ? <p>Foto pendente de envio</p> : <ManagedPhoto businessId={businessId} photo={photo}/>}))}/>
              <p className="field-help">
                A primeira foto será a capa. Deslize ou use as setas para
                conferir todas antes de salvar.
              </p>
            </section>
          </>
        )}
        {initial?.status === "published" && (
          <p className="form-notice">
            Ao salvar, as alterações serão publicadas diretamente.
          </p>
        )}
        {attempted && error && (
          <p className="field-help">
            Suas fotos prontas serão reaproveitadas. Se fechar a tela durante uma falha, as fotos que ainda não chegaram ao servidor podem precisar ser selecionadas novamente.
          </p>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="work-actions">
          <button
            type="button"
            className="button button--secondary"
            disabled={pending}
            onClick={onClose}
          >
            Cancelar
          </button>
          {step === "photos" ? (
            <button
              type="button"
              className="button button--primary"
              disabled={pending || preparing || !photos.length}
              onClick={() => setStep("details")}
            >
              Continuar
            </button>
          ) : (
            <>
              <button
                type="button"
                className="button button--secondary"
                disabled={pending}
                onClick={() => setStep("photos")}
              >
                Voltar às fotos
              </button>
              <button
                className="button button--primary"
                disabled={pending || preparing}
              >
                {pending ? "Publicando…" : initial?.status === "published" ? "Salvar alterações" : "Publicar"}
              </button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
