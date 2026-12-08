import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVoiceCapture } from "./voiceCapture";

function harness() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const getUserMedia = vi.fn<() => Promise<MediaStream>>();
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("AudioContext", undefined);
  class Recorder {
    static isTypeSupported = () => true;
    static attempts: (string | undefined)[] = [];
    state = "inactive";
    constructor(_stream: MediaStream, private options?: MediaRecorderOptions) {}
    start() {
      Recorder.attempts.push(this.options?.mimeType);
      if (this.options?.mimeType?.includes("mp4")) throw new DOMException("Encoder unavailable", "NotSupportedError");
      this.state = "recording";
    }
    stop() { this.state = "inactive"; }
  }
  vi.stubGlobal("MediaRecorder", Recorder);
  return { getUserMedia, stream, track, Recorder };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("início da gravação de voz", () => {
  it("tenta outro formato se o navegador anunciar AAC mas falhar ao iniciar", async () => {
    const { getUserMedia, stream, Recorder, track } = harness();
    getUserMedia.mockResolvedValue(stream);
    const view = renderHook(() => useVoiceCapture(vi.fn(), vi.fn()));
    await act(async () => { await view.result.current.start(); });
    expect(Recorder.attempts).toEqual(["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus"]);
    expect(view.result.current.state).toBe("recording");
    view.unmount();
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it("não finaliza um clipe vazio se o dedo for solto antes da permissão", async () => {
    const { getUserMedia, stream } = harness();
    let permit!: (stream: MediaStream) => void;
    getUserMedia.mockImplementationOnce(() => new Promise(resolve => { permit = resolve; }));
    const view = renderHook(() => useVoiceCapture(vi.fn(), vi.fn()));
    let request!: Promise<void>;
    act(() => { request = view.result.current.start(); });
    act(() => view.result.current.stop());
    await act(async () => { permit(stream); await request; });
    expect(view.result.current.state).toBe("recording");
    view.unmount();
  });

  it("sai da espera se a permissão não responder e libera uma faixa recebida depois", async () => {
    vi.useFakeTimers();
    const { getUserMedia, stream, track } = harness();
    let permit!: (stream: MediaStream) => void;
    getUserMedia.mockImplementationOnce(() => new Promise(resolve => { permit = resolve; }));
    const onError = vi.fn();
    const view = renderHook(() => useVoiceCapture(vi.fn(), onError));
    let request!: Promise<void>;
    act(() => { request = view.result.current.start(); });
    act(() => vi.advanceTimersByTime(15000));
    expect(view.result.current.state).toBe("idle");
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("não respondeu"));
    await act(async () => { permit(stream); await request; });
    expect(track.stop).toHaveBeenCalledOnce();
    view.unmount();
  });
});
