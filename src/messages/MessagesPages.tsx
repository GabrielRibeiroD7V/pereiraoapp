import {PushControl} from '../push/PushViews';
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { useAuth } from "../auth/AuthProvider";
import { useReturnRevision } from "../hooks/useReturnRevision";
import { PublicImage } from "../marketplace/PublicImage";
import { useMessages, useMessageStatus } from "./MessagesProvider";
import { messageError } from "./repository";
import type { ChatMessage, Conversation, MessageTarget } from "./repository";
import { ChatComposer } from "./ChatComposer";
import { ChatMediaView, ConversationPreview, MediaReceipt } from "./ChatMediaView";
import "./messages.scss";

function nameOf(item: Conversation) {
  return item.side === "account" ? item.peerName || "Conta PEREIRÃO" : item.side === "customer" ? item.businessName : item.customerName;
}

function profileOf(item: Conversation) {
  if (item.contactProfile?.slug) return `/prestadores/${item.contactProfile.slug}`;
  if (item.side === 'account' && item.peerId) return `/pessoas/${item.peerId}`;
  if (item.side === 'customer' && item.businessSlug) return `/prestadores/${item.businessSlug}`;
  if (item.side === 'professional' && item.customerId) return `/pessoas/${item.customerId}`;
  return undefined;
}

function mergeMessages(previous: ChatMessage[], next: ChatMessage[]) {
  return [...new Map([...previous,...next].map(item=>[item.id,item])).values()]
    .sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
}

function Avatar({ item, target }: { item?: Conversation; target?: MessageTarget | null }) {
  const business = target?.kind === "business" || (!!item && item.side === "customer");
  const businessId = target?.id || item?.businessId || "";
  const path = target?.businessAvatarPath || item?.businessAvatarPath;
  const url = target?.avatarUrl || (item?.side === "account" ? item.peerAvatarUrl : item?.customerAvatarUrl);
  const contact = item?.contactProfile;
  if (contact?.avatarPath) return <span className="chat-avatar"><PublicImage businessId={contact.businessId} path={contact.avatarPath} alt="" avatar /></span>;
  return <span className="chat-avatar">{business && path ? <PublicImage businessId={businessId} path={path} alt="" avatar /> : <ProfileAvatar src={business ? undefined : url} business={business} />}</span>;
}

function Composer({ value, setValue, onSubmit, pending, disabled, first = false }: { value: string; setValue: (value: string) => void; onSubmit: (event: FormEvent) => void; pending: boolean; disabled?: boolean; first?: boolean }) {
  return <form className="chat-composer" onSubmit={onSubmit}>
    <label className="sr-only" htmlFor={first ? "first-message" : "reply-message"}>{first ? "Sua mensagem" : "Responder"}</label>
    <textarea id={first ? "first-message" : "reply-message"} value={value} onChange={event => setValue(event.target.value)} maxLength={2000} rows={1} required placeholder="Mensagem…" onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
    <button type="submit" aria-label={first ? "Enviar mensagem" : "Enviar"} disabled={disabled || pending || !value.trim()}><Send aria-hidden="true" size={22} /></button>
  </form>;
}

export function MessagesInboxPage() {
  const { session } = useAuth();
  return <MessagesInbox key={session?.user.id ?? 'signed-out'} />;
}

function MessagesInbox() {
  const repository = useMessages(), { session } = useAuth(), { revision } = useMessageStatus();
  const resume = useReturnRevision();
  const loadRevision = useRef(0);
  const [items, setItems] = useState<Conversation[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const load = useCallback(async () => { if (!repository) { setLoading(false); return; } const request = ++loadRevision.current; try { const next = await repository.list(); if(request !== loadRevision.current)return; setItems(next); setError(""); } catch (cause) { if(request === loadRevision.current)setError(messageError(cause)); } finally { if(request === loadRevision.current)setLoading(false); } }, [repository]);
  useEffect(() => { void load(); const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30000); return () => { loadRevision.current++; window.clearInterval(timer); }; }, [load, session?.user.id, revision, resume]);
  return <div className="messages-page inbox-page">
    <header className="inbox-header"><div><h1>Mensagens</h1><p>Conversas no PEREIRÃO</p></div><PushControl compact /></header>
    {!repository && <p role="status">Mensagens indisponíveis neste momento.</p>}
    {loading && <p role="status">Carregando conversas…</p>}
    {error && <div role="alert" className="form-error"><p>{error}</p><button type="button" className="text-link" onClick={() => void load()}>Tentar novamente</button></div>}
    {repository && !loading && !error && !items.length && <div className="chat-empty"><strong>Ainda não há conversas</strong><p>Encontre um profissional e envie a primeira mensagem.</p><Link className="button button--primary" to="/buscar">Buscar profissionais</Link></div>}
    <ul className="conversation-list">{items.map(item => {
      const profile = profileOf(item);
      const name = nameOf(item);
      return <li key={item.id} className={item.unreadCount ? "conversation-list__unread" : ""}>
        {profile ? <Link className="conversation-list__avatar" to={profile} aria-label={`Foto do perfil de ${name}`}><Avatar item={item} /></Link> : <Avatar item={item} />}
        <div className="conversation-list__copy">
          <div className="conversation-list__top">
            {profile ? <Link className="conversation-list__profile" to={profile}><strong>{name}</strong></Link> : <strong>{name}</strong>}
            <time dateTime={item.updatedAt}>{new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(item.updatedAt))}</time>
          </div>
          {item.side === "professional" && <small>{item.businessName}</small>}
          <Link className="conversation-list__preview" to={`/mensagens/${item.id}`} aria-label={`Abrir conversa com ${name}`}>
            <ConversationPreview item={item} />
            {!!item.unreadCount && <span className="conversation-list__badge" aria-label={`${item.unreadCount} mensagens não lidas`}>{item.unreadCount > 99 ? "99+" : item.unreadCount}</span>}
          </Link>
        </div>
      </li>;
    })}</ul>
  </div>;
}

function NewChat({ target, back, submit, body, setBody, pending, error, available }: { target: MessageTarget | null; back: string; submit: (event: FormEvent) => void; body: string; setBody: (value: string) => void; pending: boolean; error: string; available: boolean }) {
  return <div className="messages-page chat-page new-chat-page">
    <header className="chat-header"><Link to={back} aria-label="Voltar"><ArrowLeft aria-hidden="true" /></Link><Avatar target={target} /><div><strong>{target?.name || "Nova conversa"}</strong><span>{target?.kind === "business" ? "Perfil profissional" : "Perfil PEREIRÃO"}</span></div></header>
    <main className="chat-history"><div className="chat-empty"><strong>Comece a conversa</strong><p>Envie uma mensagem para {target?.name || "este perfil"}.</p></div>{error && <p role="alert" className="form-error">{error}</p>}</main>
    <Composer value={body} setValue={setBody} onSubmit={submit} pending={pending} disabled={!available} first />
  </div>;
}

export function NewConversationPage() {
  const { businessId = "" } = useParams(), repository = useMessages(), navigate = useNavigate();
  const [target, setTarget] = useState<MessageTarget | null>(null), [body, setBody] = useState(""), [pending, setPending] = useState(false), [error, setError] = useState("");
  const busy = useRef(false);
  useEffect(() => { let live = true; void repository?.businessTarget?.(businessId).then(value => { if (live) setTarget(value); }).catch(() => {}); return () => { live = false; }; }, [repository, businessId]);
  async function submit(event: FormEvent) { event.preventDefault(); if (!repository || busy.current || !body.trim()) return; busy.current = true; setPending(true); setError(""); try { navigate(`/mensagens/${await repository.open(businessId, body.trim())}`, { replace: true }); } catch (cause) { setError(messageError(cause)); } finally { busy.current = false; setPending(false); } }
  return <NewChat target={target} back={`/prestadores/${target?.slug || businessId}`} submit={submit} body={body} setBody={setBody} pending={pending} error={error} available={!!repository} />;
}

export function ConversationPage() {
  const { session } = useAuth(), { conversationId = '' } = useParams();
  return <Conversation key={`${session?.user.id ?? 'signed-out'}:${conversationId}`} />;
}

function Conversation() {
  const { conversationId = "" } = useParams(), repository = useMessages(), { session } = useAuth(), { revision, refresh } = useMessageStatus();
  const resume = useReturnRevision();
  const [conversation, setConversation] = useState<Conversation | null>(null), [items, setItems] = useState<ChatMessage[]>([]), [older, setOlder] = useState(false), [loading, setLoading] = useState(true), [pending, setPending] = useState(false), [body, setBody] = useState(""), [error, setError] = useState("");
  const busy = useRef(false), request = useRef<{body:string;id:string}|null>(null), historyPane = useRef<HTMLElement>(null), loadRevision = useRef(0);
  const nearLatest = useRef(true);
  // Only confirmed pages enter this cache; optimistic request IDs never survive reconciliation.
  const history=useRef<{items:ChatMessage[];hasMore:boolean}>({items:[],hasMore:false}),paging=useRef(false);
  const load = useCallback(async () => {
    if (!repository) { setLoading(false); return; }
    const rev = ++loadRevision.current;
    try {
      const [conversations, page] = await Promise.all([repository.list(), repository.messages(conversationId)]);
      if (rev !== loadRevision.current) return;
      const current = conversations.find(item => item.id === conversationId);
      if (!current) throw { code: "42501" };
      const known=new Set(history.current.items.map(item=>item.id));
      const connected=page.items.some(item=>known.has(item.id));
      // A disjoint latest window may contain a gap after a long absence. Restart its cursor
      // rather than stitch non-contiguous history and falsely mark it complete.
      history.current=connected
        ? {...history.current,items:mergeMessages(history.current.items,page.items)}
        : {items:mergeMessages([],page.items),hasMore:page.hasMore};
      setConversation(current.side === "professional" ? { ...current, customerId: current.customerId ?? page.customerId } : current); setItems(history.current.items); setOlder(history.current.hasMore); setError("");
      if (document.visibilityState !== 'hidden') {
        await repository.markRead?.(conversationId);
        if(rev === loadRevision.current)refresh();
      }
    } catch (cause) { if (rev === loadRevision.current) setError(messageError(cause)); }
    finally { if (rev === loadRevision.current) setLoading(false); }
  }, [repository, conversationId, refresh]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 12000);
    return () => { loadRevision.current++; window.clearInterval(timer); };
  }, [load, session?.user.id, revision, resume]);
  const lastMessageId=items.at(-1)?.id;
  useEffect(() => {
    const pane = historyPane.current;
    if (pane) {
      nearLatest.current = true;
      pane.scrollTop = pane.scrollHeight;
    }
  }, [lastMessageId]);
  useEffect(() => {
    const pane = historyPane.current;
    if (!pane || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const composing = pane.parentElement?.querySelector(".chat-composer:focus-within");
      if (nearLatest.current || composing) pane.scrollTop = pane.scrollHeight;
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);
  async function loadOlder() {
    const cursor=history.current.items[0]?.id;
    if (!repository || !cursor || pending || paging.current) return;
    paging.current=true;setPending(true);
    try {
      const page = await repository.messages(conversationId, cursor);
      if(history.current.items[0]?.id!==cursor)return;
      history.current={items:mergeMessages(history.current.items,page.items),hasMore:page.hasMore};
      setItems(history.current.items);setOlder(page.hasMore);setError('');
    }
    catch (cause) { setError(messageError(cause)); }
    finally { paging.current=false;setPending(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!repository || !body.trim() || busy.current) return;
    const text = body.trim(); busy.current = true; setPending(true); setError("");
    if (request.current?.body !== text) request.current = { body: text, id: crypto.randomUUID() };
    const optimistic: ChatMessage = { id: request.current.id, body: text, senderId: session?.user.id || "", createdAt: new Date().toISOString() };
    setItems(current => [...current, optimistic]); setBody("");
    try { await repository.send(conversationId, text, request.current.id); request.current = null; await load(); }
    catch (cause) { setItems(current => current.filter(item => item.id !== optimistic.id)); setBody(current => current || text); setError(messageError(cause)); }
    finally { busy.current = false; setPending(false); }
  }
  const profile = conversation ? profileOf(conversation) : undefined;
  return <div className="messages-page chat-page">
    <header className="chat-header"><Link to="/mensagens" aria-label="Voltar às conversas"><ArrowLeft aria-hidden="true" /></Link>{conversation && (profile ? <Link to={profile} aria-label="Abrir perfil do interlocutor"><Avatar item={conversation} /></Link> : <Avatar item={conversation} />)}<div><h1 className="sr-only">{conversation ? nameOf(conversation) : "Conversa"}</h1>{profile ? <Link to={profile} aria-label={profile.startsWith("/prestadores/") ? "Ver perfil profissional e WhatsApp" : "Ver publicações do perfil"}><strong aria-hidden="true">{conversation ? nameOf(conversation) : "Conversa"}</strong></Link> : <strong>{conversation ? nameOf(conversation) : "Conversa"}</strong>}<span>{conversation?.side === "professional" ? conversation.businessName : "PEREIRÃO"}</span></div></header>
    <main ref={historyPane} className="chat-history" aria-live="polite" onScroll={({ currentTarget: pane }) => {
      nearLatest.current = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 32;
    }}>
      {loading && <p role="status">Carregando mensagens…</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {older && <button className="older-messages" disabled={pending} onClick={() => void loadOlder()}>Carregar mensagens anteriores</button>}
      <ol className="message-list" aria-label="Mensagens da conversa">
        {items.map(item => {
          const mine = item.senderId === session?.user.id;
          const media = conversation?.mediaEnabled === true ? item.media : undefined;
          return <li key={item.id} className={mine ? "message-list__mine" : ""}>
            {media && repository?.mediaUrl ? <ChatMediaView media={media} readUrl={repository.mediaUrl} /> : <p>{item.body}</p>}
            <time dateTime={item.createdAt}>
              {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(item.createdAt))}
              {media && mine && <MediaReceipt read={item.read} />}
            </time>
          </li>;
        })}
      </ol>
    </main>
    {conversation && (conversation.mediaEnabled === true && repository?.sendMedia
      ? <ChatComposer conversationId={conversationId} repository={repository} body={body} setBody={setBody} submitText={submit} pending={pending} refresh={load} />
      : <Composer value={body} setValue={setBody} onSubmit={submit} pending={pending} />)}
  </div>;
}

export function NewAccountConversationPage() {
  const { authorId, workId } = useParams(), repository = useMessages(), navigate = useNavigate();
  const [target, setTarget] = useState<MessageTarget | null>(null), [body, setBody] = useState(""), [pending, setPending] = useState(false), [error, setError] = useState("");
  const busy = useRef(false), request = useRef<{ body: string; id: string } | null>(null);
  useEffect(() => { let live = true; void repository?.accountTarget?.({ author: authorId, work: workId }).then(value => { if (live) setTarget(value); }).catch(() => {}); return () => { live = false; }; }, [repository, authorId, workId]);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!repository?.openAccount || busy.current || !body.trim()) return;
    busy.current = true; setPending(true); setError(""); const text = body.trim();
    if (request.current?.body !== text) request.current = { body: text, id: crypto.randomUUID() };
    try { const id = await repository.openAccount({ author: authorId, work: workId }, text, request.current.id); navigate(`/mensagens/${id}`, { replace: true }); }
    catch (cause) { setError(messageError(cause)); }
    finally { busy.current = false; setPending(false); }
  }
  return <NewChat target={target} back={workId ? `/trabalhos/${workId}` : `/pessoas/${authorId}`} submit={submit} body={body} setBody={setBody} pending={pending} error={error} available={!!repository?.openAccount} />;
}
