import { describe, expect, it } from "vitest";
import { validateChatMedia } from "../../supabase/functions/chat-media/validate";
import { messagePushPayload } from "../../supabase/functions/message-push/payload";
import { pcmWave, voiceTime } from "./voiceCapture";

describe("chat media validation", () => {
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
