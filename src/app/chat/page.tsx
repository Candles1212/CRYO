"use client";
import { useCallback, useEffect, useState } from "react";

type Person = { authUserId: string; username: string };
type Msg = { id: string; senderId: string; text: string; createdAt: string; read: boolean; edited: boolean; deleted: boolean; replyText: string; reactions: string[] };

async function api(url: string, method = "GET", body?: object) {
  const r = await fetch(url, { method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) window.location.href = "/";
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "Something went wrong.");
  return d;
}

export default function Chat() {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [recent, setRecent] = useState<Person[]>([]);
  const [peer, setPeer] = useState<Person | null>(null);
  const [me, setMe] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState("");
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const show = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong.");

  const load = useCallback(async () => {
    if (!peer) return;
    const d = await api("/api/chat?with=" + encodeURIComponent(peer.authUserId));
    setMe(d.me); setMessages(d.messages);
  }, [peer]);

  useEffect(() => {
    if (!peer) { api("/api/conversations").then(d => setRecent(d.conversations)).catch(show); return; }
    load().catch(show);
    const timer = window.setInterval(() => load().catch(() => {}), 3000);
    return () => window.clearInterval(timer);
  }, [peer, load]);

  function search(value: string) {
    setQuery(value);
    if (value.trim().length < 2) return setPeople([]);
    api("/api/users/search?q=" + encodeURIComponent(value.trim())).then(d => setPeople(d.users)).catch(show);
  }

  function open(p: Person | null) {
    setPeer(p); setMessages([]); setQuery(""); setPeople([]); setDraft(""); setFind(""); setPicked(""); setReply(null); setEditing(""); setError("");
  }

  async function act(body: object) {
    try { await api("/api/chat", "PATCH", body); setPicked(""); await load(); } catch (e) { show(e); }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!peer || !draft.trim()) return;
    try {
      if (editing) await api("/api/chat", "PATCH", { id: editing, action: "edit", text: draft });
      else await api("/api/chat", "POST", { to: peer.authUserId, text: draft, replyTo: reply?.id });
      setDraft(""); setReply(null); setEditing(""); setError(""); await load();
    } catch (e) { show(e); }
  }

  const wrap = { maxWidth: 640, margin: "0 auto", padding: 14 } as const;
  const shown = messages.filter(m => m.text.toLowerCase().includes(find.toLowerCase()));

  if (!peer) return (
    <main style={wrap}>
      <h1>Chats</h1>
      <p><a href="/">← Back</a></p>
      <input className="search-input" value={query} onChange={e => search(e.target.value)} placeholder="Search by username…" />
      {(query.trim().length >= 2 ? people : recent).map(p => <button className="conversation-item" key={p.authUserId} onClick={() => open(p)}>@{p.username}</button>)}
      {query.trim().length >= 2 && !people.length && <p className="hint">No members found.</p>}
      {error && <p className="message error">{error}</p>}
    </main>
  );

  return (
    <main style={{ ...wrap, height: "100dvh", display: "flex", flexDirection: "column", gap: 8 }}>
      <header className="chat-header"><button className="small-action" onClick={() => open(null)}>←</button><strong>@{peer.username}</strong></header>
      <input className="search-input" value={find} onChange={e => setFind(e.target.value)} placeholder="Search in chat…" />
      <div className="message-feed" style={{ flex: 1, minHeight: 0, maxHeight: "none", overflowY: "auto" }}>
        {shown.map(m => (
          <div key={m.id} className={m.senderId === me ? "bubble mine" : "bubble"} onClick={() => !m.deleted && setPicked(picked === m.id ? "" : m.id)}>
            {m.replyText && <small>↪ {m.replyText}</small>}
            <p>{m.deleted ? <em>Message deleted</em> : m.text}</p>
            <small>{new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{m.edited && !m.deleted ? " · edited" : ""}{m.senderId === me ? (m.read ? " ✓✓" : " ✓") : ""} {m.reactions.join("")}</small>
            {picked === m.id && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {["👍", "❤️", "😂", "😮", "😢"].map(x => <button className="small-action" key={x} onClick={() => act({ id: m.id, action: "react", emoji: x })}>{x}</button>)}
                <button className="small-action" onClick={() => { setReply(m); setEditing(""); }}>Reply</button>
                {m.senderId === me && <button className="small-action" onClick={() => { setEditing(m.id); setDraft(m.text); setReply(null); }}>Edit</button>}
                {m.senderId === me && <button className="danger-action" onClick={() => act({ id: m.id, action: "delete" })}>Delete</button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {(reply || editing) && <button className="small-action" onClick={() => { setReply(null); setEditing(""); setDraft(""); }}>{editing ? "Editing message" : "Replying: " + reply!.text.slice(0, 40)} ✕</button>}
      {error && <p className="message error">{error}</p>}
      <form className="composer" onSubmit={send}>
        <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Write a message…" maxLength={4000} />
        <button className="primary" disabled={!draft.trim()}>Send</button>
      </form>
    </main>
  );
}
