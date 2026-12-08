import {sessionIdentity} from '../push/device';
import {createPushAccess} from '../push/repository';
import { supabase } from "../lib/supabase";
import { chatMediaAccess } from "./mediaTransport";

export interface Conversation {
  id: string;
  kind?: "business" | "account";
  businessId: string;
  businessName: string;
  businessSlug: string;
  businessAvatarPath?: string | null;
  customerName: string;
  customerId?: string;
  customerAvatarUrl?: string | null;
  side: "customer" | "professional" | "account";
  peerId?: string;
  peerName?: string;
  peerAvatarUrl?: string | null;
  contactProfile?: { businessId: string; slug: string; avatarPath: string | null };
  updatedAt: string;
  lastMessage: string;
  unreadCount?: number;
  mediaEnabled?: boolean;
  lastMedia?: { kind: "photo" | "voice"; count: number; duration?: number };
}
export interface ChatMedia {
  id: string;
  kind: "photo" | "voice";
  caption: string;
  files: { mime: string; bytes: number; duration?: number; width?: number; height?: number }[];
}
export interface ChatMessage {
  id: string;
  body: string;
  senderId: string;
  createdAt: string;
  media?: ChatMedia;
  read?: boolean;
}
export interface MessagePage {
  items: ChatMessage[];
  hasMore: boolean;
  customerId: string;
}
export interface MessageTarget {
  id: string;
  name: string;
  kind: "business" | "account";
  slug?: string;
  businessAvatarPath?: string | null;
  avatarUrl?: string | null;
}
export interface MessageEvent {
  conversationId: string;
  messageId: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}
export type PushState = "unsupported" | "available" | "denied" | "enabled" | "install-required" | "setup-required";
export interface MessageRepository {
  list(): Promise<Conversation[]>;
  messages(id: string, before?: string): Promise<MessagePage>;
  open(businessId: string, body: string): Promise<string>;
  send(id: string, body: string, requestId?: string): Promise<void>;
  sendMedia?(id: string, uploadId: string, kind: ChatMedia["kind"], files: Blob[], caption: string, signal: AbortSignal, progress: (ratio: number) => void): Promise<void>;
  cancelMedia?(uploadId: string): Promise<void>;
  mediaUrl?(id: string, slot: number, signal: AbortSignal): Promise<string>;
  openAccount?(
    target: { author?: string; work?: string },
    body: string,
    requestId: string,
  ): Promise<string>;
  markRead?(id: string): Promise<void>;
  unreadCount?(): Promise<number>;
  subscribe?(userId: string, listener: (event: MessageEvent) => void): () => void;
  businessTarget?(businessId: string): Promise<MessageTarget | null>;
  accountTarget?(target: { author?: string; work?: string }): Promise<MessageTarget | null>;
  pushState?(userId?: string): Promise<PushState>;
  enablePush?(userId?: string, stillCurrent?: () => boolean): Promise<PushState>;
  disablePush?(userId?: string, stillCurrent?: () => boolean): Promise<PushState>;
}
const client = supabase;
const rpc = client?.rpc.bind(client) as unknown as
  | ((name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>)
  | undefined;

export const messagesRepository: MessageRepository | null = client
  ? {
      async list() {
        const result = await rpc!("chat_conversations_with_media");
        const { data, error } = result.error?.code === "PGRST202" ? await client.rpc("account_conversations_query") : result;
        if (error) throw error;
        return data as unknown as Conversation[];
      },
      async messages(id, before) {
        const args = { target_conversation: id, before_message: before ?? null };
        const result = await rpc!("chat_messages_with_media", args);
        const { data, error } = result.error?.code === "PGRST202" ? await client.rpc("account_conversation_messages", args) : result;
        if (error) throw error;
        return data as unknown as MessagePage;
      },
      async open(businessId, body) {
        const { data, error } = await client.rpc("open_conversation", {
          target_business: businessId,
          message_body: body,
        });
        if (error) throw error;
        return data;
      },
      async openAccount(target, body, requestId) {
        const { data, error } = await client.rpc("open_account_conversation", {
          message_body: body,
          request_id: requestId,
          target_author: target.author ?? null,
          target_work: target.work ?? null,
        });
        if (error) throw error;
        return data;
      },
      async send(id, body, requestId) {
        const { error } = await client.rpc(
          "send_account_conversation_message",
          {
            target_conversation: id,
            message_body: body,
            request_id: requestId ?? crypto.randomUUID(),
          },
        );
        if (error) throw error;
      },
      async markRead(id) {
        const { error } = await rpc!("mark_conversation_read", {
          target_conversation: id,
        });
        if (error) throw error;
      },
      async unreadCount() {
        const { data, error } = await rpc!("message_unread_count");
        if (error) throw error;
        return Number(data ?? 0);
      },
      subscribe(userId, listener) {
        let stopped = false;
        const channel = client.channel(`messages:user:${userId}`, {
          config: { private: true },
        });
        channel.on(
          "broadcast",
          { event: "message_created" },
          ({ payload }) => listener(payload as MessageEvent),
        );
        void client.realtime.setAuth().then(() => {
          if (!stopped) channel.subscribe();
        });
        return () => {
          stopped = true;
          void client.removeChannel(channel);
        };
      },
      async businessTarget(businessId) {
        const { data, error } = await rpc!("message_business_target", {
          target_business: businessId,
        });
        if (error) throw error;
        return data as MessageTarget | null;
      },
      async accountTarget(target) {
        const { data, error } = await rpc!("message_account_target", {
          target_author: target.author ?? null,
          target_work: target.work ?? null,
        });
        if (error) throw error;
        return data as MessageTarget | null;
      },
      ...chatMediaAccess(rpc!, async () => (await client.auth.getSession()).data.session?.access_token),
      ...createPushAccess(rpc!,async()=>sessionIdentity((await client.auth.getSession()).data.session?.access_token)),
    }
  : null;

export function messageError(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "23514")
      return "Não foi possível enviar agora. Confira o texto, aguarde alguns segundos e verifique se o destinatário está disponível.";
    if (error.code === "42501")
      return "Você não tem acesso a esta conversa. Entre na conta correta.";
  }
  return "Não foi possível carregar ou enviar mensagens. Tente novamente.";
}
