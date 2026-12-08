import type { MessageRepository } from "./repository";

type Rpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

export function chatMediaAccess(rpc: Rpc, getToken: () => Promise<string | undefined>): Required<Pick<MessageRepository, "sendMedia" | "cancelMedia" | "mediaUrl">> {
  async function request(action: "read" | "upload", id: string, slot: number) {
    const token = await getToken();
    if (!token) throw new Error("Sessão encerrada");
    const url = new URL("/functions/v1/chat-media", import.meta.env.VITE_SUPABASE_URL);
    url.search = new URLSearchParams({ action, id, slot: String(slot) }).toString();
    return { url, token, key: String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) };
  }
  async function upload(id: string, slot: number, blob: Blob, signal: AbortSignal, progress: (bytes: number) => void) {
    const { url, token, key } = await request("upload", id, slot);
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      xhr.open("POST", url);
      xhr.timeout = 120_000;
      xhr.setRequestHeader("authorization", "Bearer " + token);
      xhr.setRequestHeader("apikey", key);
      xhr.setRequestHeader("content-type", blob.type);
      xhr.upload.onprogress = event => progress(event.loaded);
      xhr.onloadend = () => {
        signal.removeEventListener("abort", abort);
        if (xhr.status === 200) resolve();
        else reject(signal.reason ?? new Error("Falha no upload"));
      };
      signal.addEventListener("abort", abort, { once: true });
      xhr.send(blob);
    });
  }
  return {
    async sendMedia(id, uploadId, kind, files, caption, signal, progress) {
      const { data, error } = await rpc("begin_chat_upload", {
        target: id, upload_id: uploadId, media_kind: kind,
        media_files: files.map(file => ({ mime: file.type, bytes: file.size })),
      });
      if (error) throw error;
      const batch = data as { messageId?: string; uploaded?: number[] };
      if (batch?.messageId) return;
      const total = files.reduce((bytes, file) => bytes + file.size, 0);
      let completed = 0;
      for (const [slot, file] of files.entries()) {
        signal.throwIfAborted();
        if (!batch?.uploaded?.includes(slot)) {
          await upload(uploadId, slot, file, signal, bytes => progress(Math.min(.99, (completed + bytes) / total)));
        }
        completed += file.size;
        progress(Math.min(.99, completed / total));
      }
      signal.throwIfAborted();
      progress(1);
      const result = await rpc("finish_chat_upload", { upload_id: uploadId, message_caption: caption });
      if (result.error) throw result.error;
    },
    async cancelMedia(uploadId) {
      await rpc("cancel_chat_upload", { upload_id: uploadId });
    },
    async mediaUrl(id, slot, signal) {
      const { url, token, key } = await request("read", id, slot);
      const response = await fetch(url, {
        method: "POST", signal, cache: "no-store",
        headers: { authorization: "Bearer " + token, apikey: key },
      });
      if (!response.ok) throw new Error("Mídia indisponível");
      return (await response.json() as { url: string }).url;
    },
  };
}
