import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { App } from "../../../src/app/App";
import { validateChatMedia } from "../../../supabase/functions/chat-media/validate";
import type { ChatMessage, MessageRepository } from "../../../src/messages/repository";
import { createWorkFixtures } from "../../../src/test/workFixtures";
import "../../../src/styles/main.scss";

const work = createWorkFixtures();
const user = (await work.gateway.getSession())!.user.id;
const conversation = "00000000-0000-4000-8000-000000000010";
const items: ChatMessage[] = [
  { id: "seed", body: "Olá! Pode mandar fotos e contar como ficou o serviço?", senderId: "local-peer", createdAt: "2026-12-07T22:00:00-04:00" },
];
const filesById = new Map<string, Blob[]>();
const urls = new Map<string, string>();
let attempted = false;
const repo: MessageRepository = {
  async list() {
    return [{
      id: conversation, kind: "account", businessId: "", businessName: "", businessSlug: "", customerName: "",
      side: "account", peerName: "Marina · cliente", lastMessage: items.at(-1)!.body, updatedAt: items.at(-1)!.createdAt, mediaEnabled: true,
    }];
  },
  async messages() { return { items: [...items], customerId: user, hasMore: false }; },
  async open() { return conversation; },
  async send(_, body) { items.push({ id: crypto.randomUUID(), body, senderId: user, createdAt: new Date().toISOString() }); },
  async sendMedia(_, id, kind, files, caption, signal, progress) {
    if (filesById.has(id)) return;
    progress(.3);
    await new Promise(resolve => setTimeout(resolve, 500));
    signal.throwIfAborted();
    if (!attempted) { attempted = true; throw new Error("Falha simulada"); }
    const details = await Promise.all(files.map(async file => {
      const data = validateChatMedia(new Uint8Array(await file.arrayBuffer()), file.type);
      if (!data) throw new Error("Mídia inválida no teste: " + file.type);
      return { ...data, mime: file.type, bytes: file.size };
    }));
    filesById.set(id, files);
    items.push({ id, body: kind, senderId: user, createdAt: new Date().toISOString(),
      read: true, media: { id, kind, caption, files: kind === "photo" ? details.slice(0, details.length / 2) : details } });
    progress(1);
  },
  async cancelMedia() {},
  async mediaUrl(id, slot) {
    const key = id + "/" + slot;
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(filesById.get(id)![slot]!));
    return urls.get(key)!;
  },
};
window.addEventListener("pagehide", () => urls.forEach(url => URL.revokeObjectURL(url)), { once: true });
createRoot(document.getElementById("root")!).render(
  <MemoryRouter initialEntries={[`/mensagens/${conversation}`]}><App authGateway={work.gateway} messageRepository={repo} /></MemoryRouter>,
);
