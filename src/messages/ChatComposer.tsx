import { Camera, ImagePlus, Lock, Mic, Send, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, PointerEvent } from "react";
import { optimizeImage } from "../work/images";
import type { ChatMedia, MessageRepository } from "./repository";
import { useVoiceCapture, voiceTime } from "./voiceCapture";

type Draft = { kind: ChatMedia["kind"]; files: Blob[]; thumbnails?: Blob[]; id: string };

function LocalPreview({ blob, audio }: { blob: Blob; audio: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);
  if (!url) return null;
  return audio ? <audio controls src={url} preload="metadata" /> : <img src={url} alt="Prévia da foto" />;
}

interface Props {
  conversationId: string;
  repository: MessageRepository;
  body: string;
  setBody: (body: string) => void;
  submitText: (event: FormEvent) => void;
  pending: boolean;
  refresh: () => Promise<void>;
}

export function ChatComposer({ conversationId, repository, body, setBody, submitText, pending, refresh }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const gallery = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const live = useRef(true);
  const gesture = useRef<{ x: number; y: number; held: boolean; timer: ReturnType<typeof setTimeout> } | null>(null);
  const suppressClick = useRef(false);
  const capture = useVoiceCapture(blob => setDraft({ id: crypto.randomUUID(), kind: "voice", files: [blob] }), setError);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      upload.current?.abort();
      if (gesture.current) clearTimeout(gesture.current.timer);
    };
  }, []);

  async function addPhotos(selected: File[]) {
    if (!selected.length) return;
    setError("");
    const limit = 5 - (draft?.files.length ?? 0);
    if (selected.length > limit) { setError("Selecione até cinco fotos por mensagem."); return; }
    setPreparing(true);
    const files = [...(draft?.files ?? [])];
    const thumbnails = [...(draft?.thumbnails ?? [])];
    try {
      for (const file of selected) {
        const optimized = await optimizeImage(file, undefined, { targetBytes: 500_000 });
        files.push(optimized);
        thumbnails.push(await optimizeImage(new File([optimized], "foto.webp", { type: optimized.type }), undefined,
          { maxSide: 320, targetBytes: 60_000 }));
        if (!live.current) return;
      }
      setDraft({ id: crypto.randomUUID(), kind: "photo", files, thumbnails });
    } catch (cause) {
      if (live.current) setError(cause instanceof Error ? cause.message : "Não foi possível preparar as fotos.");
    } finally { if (live.current) setPreparing(false); }
  }
  function discard() {
    if (draft && attempted) void repository.cancelMedia?.(draft.id).catch(() => {});
    setDraft(null);
    setAttempted(false);
    setError("");
  }
  function cancelUpload() {
    upload.current?.abort();
    if (draft) {
      void repository.cancelMedia?.(draft.id).catch(() => {});
      setDraft({ ...draft, id: crypto.randomUUID() });
    }
    setAttempted(false);
    setError("Envio cancelado. A prévia continua disponível.");
  }
  async function submit(event: FormEvent) {
    if (!draft) { submitText(event); return; }
    event.preventDefault();
    if (!repository.sendMedia || upload.current || pending) return;
    const controller = new AbortController();
    upload.current = controller;
    setProgress(0);
    setAttempted(true);
    setError("");
    try {
      await repository.sendMedia(conversationId, draft.id, draft.kind, [...draft.files, ...(draft.thumbnails ?? [])],
        draft.kind === "photo" ? body.trim() : "", controller.signal,
        value => { if (live.current && !controller.signal.aborted) setProgress(value); });
      if (!live.current || controller.signal.aborted) return;
      setDraft(null);
      setAttempted(false);
      setBody("");
      await refresh();
    } catch {
      if (live.current && !controller.signal.aborted) setError("Falha no envio. Confira sua conexão e tente novamente.");
    } finally {
      upload.current = null;
      if (live.current) setProgress(null);
    }
  }
  function startHold(event: PointerEvent<HTMLButtonElement>) {
    if (capture.state !== "idle" || event.button !== 0) return;
    suppressClick.current = false;
    const element = event.currentTarget;
    const press = { x: event.clientX, y: event.clientY, held: false, timer: setTimeout(() => {
      press.held = true;
      setError("");
      setLocked(false);
      void capture.start();
    }, 320) };
    gesture.current = press;
    element.setPointerCapture?.(event.pointerId);
  }
  function moveHold(event: PointerEvent<HTMLButtonElement>) {
    const press = gesture.current;
    if (!press?.held) return;
    if (event.clientX < press.x - 55) {
      capture.stop(true);
      endHold(true);
    } else if (event.clientY < press.y - 55) {
      setLocked(true);
      endHold(true);
    }
  }
  function endHold(keep = false) {
    const press = gesture.current;
    if (!press) return;
    clearTimeout(press.timer);
    gesture.current = null;
    if (!press.held) return;
    suppressClick.current = true;
    if (!keep) capture.stop();
  }

  const recording = capture.state !== "idle";
  const showMic = !draft && !body.trim() && !preparing;
  const canAttach = !recording && !preparing && !attempted && progress === null && draft?.kind !== "voice" && (draft?.files.length ?? 0) < 5;
  return <form className="chat-composer chat-composer--media" onSubmit={submit}>
    {error && <p className="chat-compose-status" role="alert">{error}</p>}
    {draft && <div className="chat-draft">
      {draft.files.map((blob, slot) => <div key={slot}>
        <LocalPreview blob={blob} audio={draft.kind === "voice"} />
        {draft.kind === "photo" && progress === null && !attempted && <button type="button" aria-label={`Remover foto ${slot + 1}`} onClick={() => {
          const files = draft.files.filter((_, index) => index !== slot);
          setDraft(files.length ? { ...draft, files, thumbnails: draft.thumbnails?.filter((_, index) => index !== slot) } : null);
        }}><X size={16} /></button>}
      </div>)}
      {progress === null && <button type="button" aria-label="Descartar prévia" onClick={discard}><X size={18} /></button>}
    </div>}
    {preparing && <p role="status" className="chat-compose-status">Preparando fotos…</p>}
    {progress !== null && <div className="chat-upload" role="status">
      <progress aria-label="Progresso do envio" max={1} value={progress} />
      <span>{progress < 1 ? `Enviando ${Math.floor(progress * 100)}%` : "Confirmando envio…"}</span>
      {progress < 1 && <button type="button" aria-label="Cancelar upload" onClick={cancelUpload}><X size={18} /></button>}
    </div>}
    <div className="chat-compose-row">
      <input hidden ref={gallery} type="file" aria-label="Selecionar fotos da galeria" accept="image/*" multiple onChange={event => { void addPhotos(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={event => { void addPhotos(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      {recording ? <>
        <button type="button" aria-label="Cancelar gravação" onClick={() => capture.stop(true)}><X size={20} /></button>
        <span className="chat-capture-status" role="status">
          {capture.state === "starting" ? "Abrindo microfone…" : capture.state === "preparing" ? "Preparando áudio…" : <>
            <span className="chat-record-dot" />{voiceTime(capture.seconds)} {locked && <Lock size={14} aria-label="Gravação bloqueada" />}
          </>}
        </span>
        <span className="chat-wave" aria-hidden="true">{capture.wave.map((peak, index) => <i key={index} style={{ height: 3 + peak * 23 }} />)}</span>
        {capture.state === "recording" && <button type="button" aria-label="Finalizar gravação" onClick={() => capture.stop()}><Square size={18} /></button>}
      </> : <>
        {draft?.kind !== "voice" && <>
          <button type="button" className="chat-tool" disabled={!canAttach || pending} aria-label="Anexar fotos" title="Galeria de fotos" onClick={() => gallery.current?.click()}><ImagePlus size={20} /></button>
          <button type="button" className="chat-tool" disabled={!canAttach || pending} aria-label="Abrir câmera" onClick={() => camera.current?.click()}><Camera size={20} /></button>
          <label className="sr-only" htmlFor="reply-message">{draft ? "Legenda" : "Responder"}</label>
          <textarea id="reply-message" value={body} onChange={event => setBody(event.target.value)} maxLength={2000} rows={1}
            readOnly={progress !== null || attempted} placeholder={draft ? "Legenda opcional…" : "Mensagem…"}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />
        </>}
      </>}
      {/* Keep the pointer target mounted while holding to preserve capture on touch devices. */}
      {(showMic || gesture.current?.held) && !draft && (!recording || gesture.current?.held) &&
        <button type="button" className="chat-mic" disabled={pending} aria-label="Gravar mensagem de voz"
          onPointerDown={startHold} onPointerMove={moveHold} onPointerUp={() => endHold()} onPointerCancel={() => {
            if (gesture.current?.held && capture.state === "recording") capture.stop(true);
            endHold(true);
          }}
          onClick={event => {
            if (event.detail && suppressClick.current) {
              suppressClick.current = false;
              return;
            }
            setError(""); setLocked(false); void capture.start();
          }}><Mic size={21} /></button>}
      {!recording && !showMic && <button type="submit" aria-label={attempted ? "Reenviar" : "Enviar"}
        disabled={pending || preparing || progress !== null || (!draft && !body.trim())}><Send size={21} /></button>}
    </div>
  </form>;
}
