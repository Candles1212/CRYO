"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import s from "./chat.module.css";

type Person = { authUserId: string; username: string; lastMessage?: string; lastMessageAt?: string };
type Msg = { id: string; senderId: string; text: string; createdAt: string; read: boolean; edited: boolean; deleted: boolean; replyText: string; reactions: string[] };
type Status = { unread: Record<string, number>; online: boolean; lastSeen: string | null; typing: boolean };

async function api(url: string, method = "GET", body?: object) {
  const r = await fetch(url, { method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) window.location.href = "/";
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "Something went wrong.");
  return d;
}
const clock = (d: string) => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = (d: string) => new Date(d).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
const SMILES = ["😀", "😂", "😍", "😎", "😢", "😡", "👍", "🙏", "❤️", "🔥", "🎉", "👋"];

export default function Chat() {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const [recent, setRecent] = useState<Person[]>([]);
  const [status, setStatus] = useState<Status>({ unread: {}, online: false, lastSeen: null, typing: false });
  const [peer, setPeer] = useState<Person | null>(null);
  const [me, setMe] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [find, setFind] = useState<string | null>(null);
  const [picked, setPicked] = useState<Msg | null>(null);
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState("");
  const [forward, setForward] = useState("");
  const [smiles, setSmiles] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const typedAt = useRef(0);
  const show = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong.");

  const load = useCallback(async () => {
    setStatus(await api("/api/presence" + (peer ? "?with=" + peer.authUserId : "")));
    if (!peer) return setRecent((await api("/api/conversations")).conversations);
    const d = await api("/api/chat?with=" + peer.authUserId);
    setMe(d.me); setMessages(d.messages);
  }, [peer]);

  useEffect(() => {
    load().catch(show);
    const timer = window.setInterval(() => load().catch(() => {}), 3000);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => { end.current?.scrollIntoView(); }, [messages.length]);

  function search(value: string) {
    setQuery(value);
    if (value.trim().length < 2) return setFound([]);
    api("/api/users/search?q=" + encodeURIComponent(value.trim())).then(d => setFound(d.users)).catch(show);
  }

  async function open(p: Person | null) {
    setPeer(p); setMessages([]); setQuery(""); setFound([]); setDraft(""); setFind(null); setPicked(null); setReply(null); setEditing(""); setSmiles(false); setError("");
    if (p && forward) {
      try { await api("/api/chat", "POST", { to: p.authUserId, text: forward }); setForward(""); } catch (e) { show(e); }
    }
  }

  async function act(body: object) {
    try { await api("/api/chat", "PATCH", body); setPicked(null); await load(); } catch (e) { show(e); }
  }

  function type(value: string) {
    setDraft(value);
    if (peer && Date.now() - typedAt.current > 2000) {
      typedAt.current = Date.now();
      api("/api/presence", "POST", { to: peer.authUserId }).catch(() => {});
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!peer || !text) return;
    setDraft(""); setSmiles(false);
    try {
      if (editing) await api("/api/chat", "PATCH", { id: editing, action: "edit", text });
      else await api("/api/chat", "POST", { to: peer.authUserId, text, replyTo: reply?.id });
      setReply(null); setEditing(""); setError(""); await load();
    } catch (e) { setDraft(text); show(e); }
  }

  const avatar = (p: Person) => <span className={s.avatar}>{p.username.slice(0, 1).toUpperCase()}</span>;

  if (!peer) {
    const searching = query.trim().length >= 2;
    return (
      <main className={s.app}>
        <header className={s.bar}><h1>CRYO</h1><a className={s.icon} href="/">⚙</a></header>
        {forward && <button className={s.day} onClick={() => setForward("")}>Choose a chat to forward to ✕</button>}
        <input className={s.search} value={query} onChange={e => search(e.target.value)} placeholder="🔍 Search username" />
        <div className={s.list}>
          {(searching ? found : recent).map(p => (
            <button className={s.row} key={p.authUserId} onClick={() => open(p)}>
              {avatar(p)}
              <span className={s.copy}><strong>@{p.username}</strong><small>{searching ? "Tap to chat" : p.lastMessage || "Message deleted"}</small></span>
              {!searching && p.lastMessageAt && <span className={s.meta}>{clock(p.lastMessageAt)}<br />{status.unread[p.authUserId] ? <span className={s.badge}>{status.unread[p.authUserId]}</span> : null}</span>}
            </button>
          ))}
          {!(searching ? found : recent).length && <p className={s.empty}>{searching ? "No members found." : "Search a username to start chatting."}</p>}
        </div>
        {error && <p className={s.empty}>{error}</p>}
      </main>
    );
  }

  const shown = messages.filter(m => !find || m.text.toLowerCase().includes(find.toLowerCase()));
  const seen = status.typing ? "typing…" : status.online ? "online" : status.lastSeen ? `last seen ${day(status.lastSeen)}, ${clock(status.lastSeen)}` : "";

  return (
    <main className={s.app}>
      <header className={s.bar}>
        <button className={s.icon} onClick={() => open(null)}>←</button>
        {avatar(peer)}
        <span className={s.who}><strong>@{peer.username}</strong><small>{seen}</small></span>
        <button className={s.icon} onClick={() => setFind(find === null ? "" : null)}>🔍</button>
      </header>
      {find !== null && <input autoFocus className={s.search} value={find} onChange={e => setFind(e.target.value)} placeholder="Search in chat" />}
      <div className={s.feed}>
        {shown.map((m, i) => (
          <div key={m.id} style={{ display: "contents" }}>
            {(i === 0 || day(shown[i - 1].createdAt) !== day(m.createdAt)) && <span className={s.day}>{day(m.createdAt)}</span>}
            <div className={m.senderId === me ? `${s.msg} ${s.mine}` : s.msg} onClick={() => !m.deleted && setPicked(picked?.id === m.id ? null : m)}>
              {m.replyText && <span className={s.quote}>{m.replyText}</span>}
              {m.deleted ? <em>🚫 Message deleted</em> : m.text}
              <span className={s.time}>{m.edited && !m.deleted ? "edited " : ""}{clock(m.createdAt)} {m.senderId === me && <span className={m.read ? s.read : undefined}>{m.read ? "✓✓" : "✓"}</span>} {m.reactions.join("")}</span>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {picked && (
        <div className={s.tools}>
          {["👍", "❤️", "😂", "😮", "😢"].map(x => <button key={x} onClick={() => act({ id: picked.id, action: "react", emoji: x })}>{x}</button>)}
          <button onClick={() => { setReply(picked); setEditing(""); setPicked(null); }}>Reply</button>
          <button onClick={() => { navigator.clipboard.writeText(picked.text).catch(show); setPicked(null); }}>Copy</button>
          <button onClick={() => { setForward(picked.text); setPeer(null); setPicked(null); }}>Forward</button>
          {picked.senderId === me && <button onClick={() => { setEditing(picked.id); setDraft(picked.text); setReply(null); setPicked(null); }}>Edit</button>}
          {picked.senderId === me && <button onClick={() => act({ id: picked.id, action: "delete" })}>Delete</button>}
        </div>
      )}
      {(reply || editing) && <div className={s.tools}><button onClick={() => { setReply(null); setEditing(""); setDraft(""); }}>{editing ? "Editing message" : "Replying: " + reply!.text.slice(0, 40)} ✕</button></div>}
      {smiles && <div className={s.tools}>{SMILES.map(x => <button key={x} onClick={() => type(draft + x)}>{x}</button>)}</div>}
      {error && <p className={s.empty}>{error}</p>}
      <form className={s.compose} onSubmit={send}>
        <button type="button" className={s.icon} onClick={() => setSmiles(!smiles)}>😊</button>
        <input value={draft} onChange={e => type(e.target.value)} placeholder="Message" maxLength={4000} />
        <button className={s.send} disabled={!draft.trim()}>➤</button>
      </form>
    </main>
  );
}
