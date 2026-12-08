import { Check, CheckCheck, ChevronLeft, ChevronRight, Image as ImageIcon, Mic, Pause, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMedia, Conversation, MessageRepository } from "./repository";
import { voiceTime } from "./voiceCapture";

type ReadUrl = NonNullable<MessageRepository["mediaUrl"]>;
const pauseOthers = "pereirao:chat-audio-play";

export function ConversationPreview({ item }: { item: Conversation }) {
  const media = item.lastMedia;
  if (!media) return item.lastMessage;
  return <span className="chat-list-media">{media.kind === "voice"
    ? <><Mic size={15} /> Mensagem de voz{media.duration ? " · " + voiceTime(media.duration) : ""}</>
    : <><ImageIcon size={15} /> {media.count > 1 ? `${media.count} fotos` : "Foto"}</>}</span>;
}

function Photo({ media, slot, readUrl, onOpen, full = false }: { media: ChatMedia; slot: number; readUrl: ReadUrl; onOpen?: () => void; full?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(full);
  const [url, setUrl] = useState("");
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  const file = media.files[slot];
  useEffect(() => {
    if (visible) return;
    if (!host.current || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "120px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const fileSlot = full ? slot : slot + media.files.length;
    void readUrl(media.id, fileSlot, controller.signal).then(value => {
      if (!controller.signal.aborted) setUrl(value);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [visible, media.id, media.files.length, slot, full, readUrl, retry]);
  function reload() {
    setFailed(false);
    setUrl("");
    setRetry(value => value + 1);
  }
  return <div ref={host} className={full ? "chat-photo-full" : "chat-photo"} style={full ? undefined : { aspectRatio: file?.width && file.height ? file.width / file.height : 1 }}>
    {failed ? <button type="button" onClick={reload}>Recarregar foto</button> : url ? <button type="button"
      aria-label={full ? (zoom ? "Reduzir foto" : "Ampliar foto") : `Abrir foto ${slot + 1}`}
      className={zoom ? "chat-photo-zoomed" : undefined}
      onClick={onOpen ?? (() => setZoom(value => !value))}>
      <img alt={`Foto ${slot + 1} da mensagem`} src={url} decoding="async" loading={full ? "eager" : "lazy"}
        onError={() => retry < 1 ? reload() : setFailed(true)} />
    </button> : <span aria-label="Carregando foto"><ImageIcon size={20} /></span>}
  </div>;
}

export function VoicePlayer({ media, readUrl }: { media: ChatMedia; readUrl: ReadUrl }) {
  const audio = useRef<HTMLAudioElement>(null);
  const request = useRef<AbortController | null>(null);
  const signedAt = useRef(0);
  const seekAfterLoad = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(media.files[0]?.duration ?? 0);
  const [rate, setRate] = useState(1);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const player = audio.current;
    const pause = (event: Event) => {
      if ((event as CustomEvent).detail === player) return;
      request.current?.abort();
      setLoading(false);
      player?.pause();
    };
    window.addEventListener(pauseOthers, pause);
    return () => {
      window.removeEventListener(pauseOthers, pause);
      request.current?.abort();
      player?.pause();
      player?.removeAttribute("src");
      player?.load();
    };
  }, []);
  async function play() {
    const player = audio.current;
    if (!player || request.current) return;
    if (!player.paused) { player.pause(); return; }
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    setLoading(true);
    try {
      if (!player.getAttribute("src") || Date.now() - signedAt.current > 105_000 || player.error) {
        const url = await readUrl(media.id, 0, controller.signal);
        if (controller.signal.aborted) return;
        seekAfterLoad.current = seconds >= duration ? 0 : seconds;
        player.src = url;
        signedAt.current = Date.now();
      }
      player.playbackRate = rate;
      await player.play();
    } catch (cause) {
      if (!(cause instanceof DOMException) || cause.name !== "NotAllowedError") signedAt.current = 0;
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  return <div className="chat-voice">
    <audio ref={audio} preload="none" onPlaying={event => {
      window.dispatchEvent(new CustomEvent(pauseOthers, { detail: event.currentTarget }));
      setPlaying(true);
    }} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onTimeUpdate={event => { if (seekAfterLoad.current === null) setSeconds(event.currentTarget.currentTime); }}
      onLoadedMetadata={event => {
        const player = event.currentTarget;
        if (Number.isFinite(player.duration)) setDuration(player.duration);
        if (seekAfterLoad.current !== null) {
          player.currentTime = seekAfterLoad.current;
          seekAfterLoad.current = null;
        }
      }}
      onError={() => { signedAt.current = 0; setFailed(true); setPlaying(false); }} />
    <button type="button" aria-label={playing ? "Pausar áudio" : "Reproduzir áudio"} disabled={loading} onClick={() => void play()}>
      {playing ? <Pause size={20} /> : <Play size={20} />}
    </button>
    <div>
      <input type="range" aria-label="Posição do áudio" min={0} max={duration || 1} step={0.1} value={Math.min(duration, seconds)}
        disabled={!duration} onChange={event => {
          const next = Number(event.target.value);
          setSeconds(next);
          const player = audio.current;
          if (player && player.readyState > 0 && !player.error && Date.now() - signedAt.current < 105_000) {
            player.currentTime = next;
          } else if (player && !player.paused) {
            player.pause();
          }
        }} />
      <small>{voiceTime(seconds)} / {voiceTime(duration)}</small>
    </div>
    <button type="button" aria-label="Alterar velocidade" onClick={() => {
      const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
      setRate(next);
      if (audio.current) audio.current.playbackRate = next;
    }}>{String(rate).replace(".", ",")}×</button>
    {failed && <span role="alert">Toque em reproduzir para tentar novamente.</span>}
  </div>;
}

export function ChatMediaView({ media, readUrl }: { media: ChatMedia; readUrl: ReadUrl }) {
  const [slot, setSlot] = useState(-1);
  const modal = useRef<HTMLDialogElement>(null);
  const swipe = useRef<number | null>(null);
  function navigatePhoto(delta: number) { setSlot(value => Math.max(0, Math.min(media.files.length - 1, value + delta))); }
  if (media.kind === "voice") return <VoicePlayer media={media} readUrl={readUrl} />;
  return <>
    <div className="chat-photo-grid">{media.files.map((_, index) => <Photo key={index} media={media} slot={index} readUrl={readUrl} onOpen={() => {
      setSlot(index);
      modal.current?.showModal();
    }} />)}</div>
    {media.caption && <p>{media.caption}</p>}
    <dialog ref={modal} className="chat-gallery" aria-label="Visualizador de fotos"
      onKeyDown={event => { if (event.key === "ArrowLeft") navigatePhoto(-1); if (event.key === "ArrowRight") navigatePhoto(1); }}
      onTouchStart={event => { swipe.current = event.touches.length === 1 ? event.touches[0]?.clientX ?? null : null; }}
      onTouchEnd={event => {
        const touch = event.changedTouches[0];
        if (swipe.current === null || !touch) return;
        const distance = touch.clientX - swipe.current;
        if (Math.abs(distance) > 60) navigatePhoto(distance < 0 ? 1 : -1);
        swipe.current = null;
      }}
      onClose={() => setSlot(-1)}>
      <header><span>{Math.max(0, slot + 1)} / {media.files.length}</span><button type="button" aria-label="Fechar visualizador" onClick={() => modal.current?.close()}><X /></button></header>
      {slot >= 0 && <Photo key={slot} media={media} slot={slot} readUrl={readUrl} full />}
      {media.files.length > 1 && <footer>
        <button type="button" aria-label="Foto anterior" disabled={slot <= 0} onClick={() => navigatePhoto(-1)}><ChevronLeft /></button>
        <button type="button" aria-label="Próxima foto" disabled={slot >= media.files.length - 1} onClick={() => navigatePhoto(1)}><ChevronRight /></button>
      </footer>}
    </dialog>
  </>;
}

export function MediaReceipt({ read }: { read?: boolean }) {
  return read ? <CheckCheck size={14} aria-label="Lida" /> : <Check size={14} aria-label="Enviada" />;
}
