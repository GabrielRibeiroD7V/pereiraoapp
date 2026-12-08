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

async function prepareVoice(recording: Blob, context: AudioContext) {
  const data = await recording.arrayBuffer();
  if (recording.type.startsWith("audio/mp4") && validateChatMedia(new Uint8Array(data), "audio/mp4")) {
    return new Blob([data], { type: "audio/mp4" });
  }
  // Opus containers differ across browsers. Send standard mono PCM if AAC is unavailable.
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
  stream: MediaStream; context: AudioContext; recorder: MediaRecorder;
  frame: number; deadline: ReturnType<typeof setTimeout>; cancelled: boolean;
};

export function useVoiceCapture(onReady: (blob: Blob) => void, onError: (message: string) => void) {
  const current = useRef<Capture | null>(null);
  const sequence = useRef(0);
  const stopWhenReady = useRef(false);
  const [state, setState] = useState<"idle" | "starting" | "recording" | "preparing">("idle");
  const [seconds, setSeconds] = useState(0);
  const [wave, setWave] = useState<number[]>([]);
  function release(capture: Capture) {
    cancelAnimationFrame(capture.frame);
    clearTimeout(capture.deadline);
    capture.stream.getTracks().forEach(track => track.stop());
  }
  function stop(discard = false) {
    const capture = current.current;
    if (!capture) {
      if (discard) { sequence.current++; setState("idle"); }
      else stopWhenReady.current = true;
      return;
    }
    capture.cancelled ||= discard;
    if (capture.recorder.state !== "inactive") capture.recorder.stop();
    release(capture);
    if (discard) setState("idle");
    else setState("preparing");
  }
  useEffect(() => () => {
    sequence.current++;
    const capture = current.current;
    if (!capture) return;
    capture.cancelled = true;
    release(capture);
    if (capture.recorder.state !== "inactive") capture.recorder.stop();
    void capture.context.close().catch(() => {});
    current.current = null;
  }, []);
  async function start() {
    if (current.current || state !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined" || typeof AudioContext === "undefined") {
      onError("Este navegador não oferece gravação de voz.");
      return;
    }
    const generation = ++sequence.current;
    stopWhenReady.current = false;
    setState("starting");
    setSeconds(0);
    setWave([]);
    let context: AudioContext | undefined;
    let stream: MediaStream | undefined;
    try {
      context = new AudioContext();
      void context.resume().catch(() => {});
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      if (generation !== sequence.current) {
        stream.getTracks().forEach(track => track.stop());
        await context.close();
        return;
      }
      const formats = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/ogg;codecs=opus"];
      let selected: MediaRecorder | undefined;
      for (const mimeType of formats) {
        if (!MediaRecorder.isTypeSupported?.(mimeType)) continue;
        try { selected = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 }); } catch { continue; }
        break;
      }
      const recorder = selected ?? new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      const signal = new Uint8Array(analyser.fftSize);
      const chunks: Blob[] = [];
      const started = performance.now();
      let lastWave = 0, bytes = 0;
      const capture: Capture = { stream, context, recorder, frame: 0, cancelled: false, deadline: setTimeout(() => stop(), MAX_VOICE_SECONDS * 1000) };
      current.current = capture;
      recorder.ondataavailable = event => {
        bytes += event.data.size;
        if (event.data.size) chunks.push(event.data);
        if (bytes > 5 * 1024 * 1024) {
          stop(true);
          onError("A gravação ultrapassou 5 MB.");
        }
      };
      recorder.onerror = () => { stop(true); onError("A gravação foi interrompida."); };
      for (const track of stream.getTracks()) track.onended = () => {
        if (recorder.state !== "inactive") { stop(); onError("O microfone foi interrompido. Confira a prévia."); }
      };
      recorder.onstop = async () => {
        release(capture);
        try {
          if (!capture.cancelled && generation === sequence.current) {
            setState("preparing");
            const blob = await prepareVoice(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type }), capture.context);
            if (!capture.cancelled && generation === sequence.current) onReady(blob);
          }
        } catch {
          if (!capture.cancelled && generation === sequence.current) onError("Não foi possível preparar o áudio. Grave novamente.");
        } finally {
          if (capture.context.state !== "closed") await capture.context.close().catch(() => {});
          if (current.current === capture) current.current = null;
          if (generation === sequence.current) setState("idle");
        }
      };
      function meter(now: number) {
        if (recorder.state !== "recording") return;
        setSeconds(Math.min(MAX_VOICE_SECONDS, Math.floor((now - started) / 1000)));
        if (now - lastWave > 65) {
          analyser.getByteTimeDomainData(signal);
          const rms = Math.sqrt(signal.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / signal.length);
          setWave(old => [...old.slice(-23), Math.min(1, rms * 4)]);
          lastWave = now;
        }
        capture.frame = requestAnimationFrame(meter);
      }
      recorder.start(1000);
      capture.frame = requestAnimationFrame(meter);
      setState("recording");
      if (stopWhenReady.current) stop();
    } catch (error) {
      const capture = current.current;
      if (capture?.stream === stream && capture) { release(capture); current.current = null; }
      stream?.getTracks().forEach(track => track.stop());
      if (context && context.state !== "closed") void context.close().catch(() => {});
      if (generation === sequence.current) {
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
