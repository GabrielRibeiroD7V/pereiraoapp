import { useEffect, useRef, useState } from "react";
import { validateChatMedia } from "../../supabase/functions/chat-media/validate";

export const MAX_VOICE_SECONDS = 300;
const sampleRate = 8000;

export function pcmWave(samples: Float32Array) {
  const count = Math.min(samples.length, sampleRate * MAX_VOICE_SECONDS);
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);
  const tag = (offset: number, word: string) => [...word].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  tag(0, "RIFF"); view.setUint32(4, buffer.byteLength - 8, true);
  tag(8, "WAVE"); tag(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, "data"); view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const value = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + 2 * i, value * (value < 0 ? 32768 : 32767), true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

async function prepareVoice(recording: Blob, context?: AudioContext) {
  if (!recording.size) throw new Error("Áudio vazio");
  const data = await recording.arrayBuffer();
  if (recording.type.startsWith("audio/mp4") && validateChatMedia(new Uint8Array(data), "audio/mp4")) {
    return new Blob([data], { type: "audio/mp4" });
  }
  // Opus containers differ across browsers. Send standard mono PCM if AAC is unavailable.
  if (!context) throw new Error("Conversão de áudio indisponível");
  const decoded = await context.decodeAudioData(data);
  if (!decoded.length) throw new Error("Áudio vazio");
  const frames = Math.min(sampleRate * MAX_VOICE_SECONDS, Math.ceil(decoded.duration * sampleRate));
  const offline = new OfflineAudioContext(1, frames, sampleRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  return pcmWave((await offline.startRendering()).getChannelData(0));
}

type Capture = {
  stream: MediaStream; context?: AudioContext; recorder: MediaRecorder;
  frame: number; deadline: ReturnType<typeof setTimeout>; cancelled: boolean;
  stopping: boolean;
  stopDeadline?: ReturnType<typeof setTimeout>;
};

function startRecorder(stream: MediaStream) {
  const formats = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/ogg;codecs=opus"];
  for (const mimeType of formats) {
    if (!MediaRecorder.isTypeSupported?.(mimeType)) continue;
    try {
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
      recorder.start(1000);
      return recorder;
    } catch { /* Some mobile engines accept the MIME query but reject start(). */ }
  }
  const recorder = new MediaRecorder(stream);
  recorder.start();
  return recorder;
}

function closeContext(context?: AudioContext) {
  if (context && context.state !== "closed") void context.close().catch(() => {});
}

export function useVoiceCapture(onReady: (blob: Blob) => void, onError: (message: string) => void) {
  const current = useRef<Capture | null>(null);
  const sequence = useRef(0);
  const permissionDeadline = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingContext = useRef<AudioContext | undefined>(undefined);
  const [state, setState] = useState<"idle" | "starting" | "recording" | "preparing">("idle");
  const [seconds, setSeconds] = useState(0);
  const [wave, setWave] = useState<number[]>([]);
  function release(capture: Capture) {
    cancelAnimationFrame(capture.frame);
    clearTimeout(capture.deadline);
    clearTimeout(capture.stopDeadline);
    capture.stream.getTracks().forEach(track => track.stop());
  }
  function stop(discard = false) {
    const capture = current.current;
    if (!capture) {
      if (discard) {
        sequence.current++;
        clearTimeout(permissionDeadline.current);
        closeContext(pendingContext.current);
        pendingContext.current = undefined;
        setState("idle");
      }
      return;
    }
    if (discard) {
      capture.cancelled = true;
      try { if (capture.recorder.state !== "inactive") capture.recorder.stop(); } catch { /* Release the tracks below. */ }
      release(capture);
      closeContext(capture.context);
      current.current = null;
      sequence.current++;
      setState("idle");
      return;
    }
    if (capture.stopping) return;
    capture.stopping = true;
    cancelAnimationFrame(capture.frame);
    clearTimeout(capture.deadline);
    setState("preparing");
    capture.stopDeadline = setTimeout(() => {
      stop(true);
      onError("O navegador não concluiu o áudio. Tente gravar novamente.");
    }, 12000);
    try { if (capture.recorder.state !== "inactive") capture.recorder.stop(); }
    catch {
      stop(true);
      onError("O navegador não concluiu o áudio. Tente gravar novamente.");
    }
  }
  useEffect(() => () => {
    sequence.current++;
    clearTimeout(permissionDeadline.current);
    closeContext(pendingContext.current);
    const capture = current.current;
    if (!capture) return;
    capture.cancelled = true;
    release(capture);
    try { if (capture.recorder.state !== "inactive") capture.recorder.stop(); } catch { /* Already releasing capture. */ }
    closeContext(capture.context);
    current.current = null;
  }, []);
  async function start() {
    if (current.current || state !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError("Este navegador não oferece gravação de voz.");
      return;
    }
    const generation = ++sequence.current;
    setState("starting");
    setSeconds(0);
    setWave([]);
    let context: AudioContext | undefined;
    let stream: MediaStream | undefined;
    try {
      try {
        context = new AudioContext();
        pendingContext.current = context;
        void context.resume().catch(() => {});
      } catch { /* Web Audio is optional when the browser records AAC natively. */ }
      permissionDeadline.current = setTimeout(() => {
        if (generation !== sequence.current) return;
        stop(true);
        onError("O microfone não respondeu. Confira a permissão e tente novamente.");
      }, 15000);
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      if (generation !== sequence.current) {
        stream.getTracks().forEach(track => track.stop());
        closeContext(context);
        return;
      }
      clearTimeout(permissionDeadline.current);
      pendingContext.current = undefined;
      const recorder = startRecorder(stream);
      let analyser: AnalyserNode | undefined;
      try {
        if (context) {
          analyser = context.createAnalyser();
          analyser.fftSize = 256;
          context.createMediaStreamSource(stream).connect(analyser);
        }
      } catch {
        analyser = undefined;
      }
      const signal = new Uint8Array(analyser?.fftSize ?? 0);
      const chunks: Blob[] = [];
      const started = performance.now();
      let lastWave = 0, bytes = 0;
      const capture: Capture = { stream, context, recorder, frame: 0, cancelled: false, stopping: false, deadline: setTimeout(() => stop(), MAX_VOICE_SECONDS * 1000) };
      current.current = capture;
      recorder.ondataavailable = event => {
        if (current.current !== capture || capture.cancelled) return;
        bytes += event.data.size;
        if (event.data.size) chunks.push(event.data);
        if (bytes > 5 * 1024 * 1024) {
          stop(true);
          onError("A gravação ultrapassou 5 MB.");
        }
      };
      recorder.onerror = () => {
        if (current.current !== capture || capture.cancelled) return;
        stop(true);
        onError("A gravação foi interrompida.");
      };
      for (const track of stream.getTracks()) track.onended = () => {
        if (current.current === capture && recorder.state !== "inactive" && !capture.stopping) {
          stop();
          onError("O microfone foi interrompido. Confira a prévia.");
        }
      };
      recorder.onstop = async () => {
        release(capture);
        try {
          if (!capture.cancelled && generation === sequence.current) {
            setState("preparing");
            capture.stopDeadline = setTimeout(() => {
              if (generation !== sequence.current) return;
              stop(true);
              onError("O áudio demorou para processar. Tente gravar novamente.");
            }, 15000);
            const blob = await prepareVoice(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type }), capture.context);
            if (!capture.cancelled && generation === sequence.current) onReady(blob);
          }
        } catch {
          if (!capture.cancelled && generation === sequence.current) onError("Não foi possível preparar o áudio. Grave novamente.");
        } finally {
          clearTimeout(capture.stopDeadline);
          closeContext(capture.context);
          if (current.current === capture) current.current = null;
          if (generation === sequence.current) setState("idle");
        }
      };
      function meter(now: number) {
        if (recorder.state !== "recording") return;
        setSeconds(Math.min(MAX_VOICE_SECONDS, Math.floor((now - started) / 1000)));
        if (analyser && now - lastWave > 65) {
          analyser.getByteTimeDomainData(signal);
          const rms = Math.sqrt(signal.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / signal.length);
          setWave(old => [...old.slice(-23), Math.min(1, rms * 4)]);
          lastWave = now;
        }
        capture.frame = requestAnimationFrame(meter);
      }
      capture.frame = requestAnimationFrame(meter);
      setState("recording");
    } catch (error) {
      const capture = current.current;
      if (capture?.stream === stream && capture) { release(capture); current.current = null; }
      stream?.getTracks().forEach(track => track.stop());
      closeContext(context);
      if (generation === sequence.current) {
        clearTimeout(permissionDeadline.current);
        pendingContext.current = undefined;
        setState("idle");
        onError(error instanceof DOMException && error.name === "NotAllowedError"
          ? "Permita o acesso ao microfone nas configurações do navegador."
          : "O microfone está indisponível.");
      }
    }
  }
  return { state, seconds, wave, start, stop };
}

export function voiceTime(seconds = 0) {
  const whole = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}
