import { describe, expect, it } from "vitest";
import { validateChatMedia } from "../../supabase/functions/chat-media/validate";
import { messagePushPayload } from "../../supabase/functions/message-push/payload";
import { pcmWave, voiceTime } from "./voiceCapture";

function fragmentedAac(samples: number) {
  const u32 = (value: number) => Buffer.from([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]);
  const box = (name: string, ...parts: Uint8Array[]) =>
    Buffer.concat([u32(8 + parts.reduce((size, part) => size + part.length, 0)), Buffer.from(name), ...parts]);
  const track = box("trak", box("tkhd", Buffer.alloc(12), u32(1)),
    box("mdia", box("mdhd", Buffer.alloc(12), u32(48000)),
      box("hdlr", Buffer.alloc(8), Buffer.from("soun")),
      box("minf", box("stbl", box("stsd", u32(0), u32(1), u32(8), Buffer.from("mp4a"))))));
  return Buffer.concat([box("ftyp", Buffer.from("isom")), box("moov", box("mvhd", Buffer.alloc(12), u32(1000), u32(0)),
    track, box("mvex", box("trex", u32(0), u32(1), u32(1), u32(1024), u32(0), u32(0)))),
  box("moof", box("traf", box("tfhd", u32(0), u32(1)), box("tfdt", u32(0), u32(0)),
    box("trun", u32(0), u32(samples)))), box("mdat", Buffer.from([0]))]);
}

describe("chat media validation", () => {
  it("keeps fragmented AAC without trusting the empty movie duration", () => {
    expect(validateChatMedia(fragmentedAac(48), "audio/mp4")).toEqual({ duration: 1.024 });
    expect(validateChatMedia(fragmentedAac(15000), "audio/mp4")).toBeNull();
  });
  it("accepts canonical PCM voice and enforces the five minute recording ceiling", async () => {
    const clip = pcmWave(new Float32Array(8000));
    expect(validateChatMedia(new Uint8Array(await clip.arrayBuffer()), clip.type)).toEqual({ duration: 1 });
    const long = pcmWave(new Float32Array(8000 * 301));
    expect(validateChatMedia(new Uint8Array(await long.arrayBuffer()), long.type)).toEqual({ duration: 300 });
    expect(voiceTime(90)).toBe("1:30");
  });

  it("rejects executable payloads, forged image headers and oversized files", () => {
    const code = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    for (const type of ["image/webp", "audio/wav", "audio/mp4"]) expect(validateChatMedia(code, type)).toBeNull();
    expect(validateChatMedia(new Uint8Array(5242881), "audio/wav")).toBeNull();
  });

  it("uses fixed push summaries without caption or private URL", () => {
    const fields = {
      conversationId: "00000000-0000-4000-8000-000000000001",
      recipientId: "00000000-0000-4000-8000-000000000002",
      senderId: "00000000-0000-4000-8000-000000000003",
      body: "confidential caption https://example.org/private",
    };
    expect(messagePushPayload({ ...fields, mediaKind: "voice" })?.body).toBe("Enviou uma mensagem de voz.");
    expect(messagePushPayload({ ...fields, mediaKind: "photo" })?.body).toBe("Enviou uma foto.");
    expect(messagePushPayload({ ...fields, mediaKind: "photos" })?.body).toBe("Enviou fotos.");
    expect(messagePushPayload(fields)?.url).toBe("/mensagens/" + fields.conversationId);
  });
});
