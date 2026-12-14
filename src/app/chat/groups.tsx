"use client";

import { useCallback, useEffect, useState } from "react";

type Group = { id: string; name: string; count: number };
type Message = { id: string; text: string; mine: boolean; from: string };

export default function Groups() {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [current, setCurrent] = useState<Group | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [members, setMembers] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  // Take over the Communities buttons before their "coming soon" handler runs.
  useEffect(() => {
    const take = (event: MouseEvent) => {
      const button = (event.target as Element).closest(".x-tab, .x-comm");
      if (!button?.textContent?.includes("Communities")) return;
      event.stopPropagation();
      setOpen(true);
    };
    document.addEventListener("click", take, true);
    return () => document.removeEventListener("click", take, true);
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await (await fetch("/api/groups" + (current ? "?id=" + current.id : ""), { cache: "no-store" })).json();
      if (data.error) setError(data.error);
      else if (current) { setMessages(data.messages); setMembers(data.members); }
      else setGroups(data.groups);
    } catch { setError("Check your connection."); }
  }, [current]);

  useEffect(() => {
    if (!open) return;
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [open, load]);

  async function post(action: string, value = "") {
    setError("");
    try {
      const response = await fetch("/api/groups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, value, id: current?.id }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error); return false; }
      await load();
      return true;
    } catch { setError("Check your connection."); return false; }
  }

  if (!open) return null;
  const box = { flex: 1, minWidth: 0, padding: 12, borderRadius: 999, border: "1px solid #1b2a4d", background: "#0d1730", color: "#fff" };
  const button = { border: 0, borderRadius: 999, background: "#0a66ff", color: "#fff", padding: "10px 16px" };
  const bar = { display: "flex", gap: 8, alignItems: "center", padding: 12 };
  const back = () => { setError(""); setText(""); setMessages([]); setMembers([]); if (current) setCurrent(null); else setOpen(false); };

  return (
    <div role="dialog" style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", flexDirection: "column", maxWidth: 600, margin: "0 auto", background: "#050a17", color: "#fff" }}>
      <div style={bar}>
        <button style={button} onClick={back} aria-label="Back">←</button>
        <strong style={{ flex: 1, fontSize: 20 }}>{current?.name || "Communities"}</strong>
        {current && <button style={button} onClick={() => { const name = window.prompt("Username to add"); if (name) post("add", name); }}>Add</button>}
        {current && <button style={{ ...button, background: "#3a1420" }} onClick={async () => { if (window.confirm("Leave this group?") && await post("leave")) back(); }}>Leave</button>}
      </div>
      <small style={{ padding: "0 14px", color: "#8d9cc4" }}>{current ? members.join(", ") + " · " : ""}Group messages are not end-to-end encrypted.</small>
      <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
        {current ? messages.map(m => (
          <div key={m.id} style={{ width: "fit-content", maxWidth: "80%", margin: "8px 0", marginLeft: m.mine ? "auto" : 0, padding: "10px 14px", borderRadius: 16, background: m.mine ? "#0a66ff" : "#121d38", overflowWrap: "anywhere" }}>
            {!m.mine && <small style={{ display: "block", color: "#35b4ff" }}>@{m.from}</small>}{m.text}
          </div>
        )) : groups.map(g => (
          <button key={g.id} onClick={() => { setError(""); setText(""); setCurrent(g); }} style={{ display: "block", width: "100%", textAlign: "left", padding: 16, border: 0, borderBottom: "1px solid #16213d", background: "none", color: "#fff" }}>
            <strong>👥 {g.name}</strong><br /><small style={{ color: "#8d9cc4" }}>{g.count} members</small>
          </button>
        ))}
        {!current && !groups.length && <p style={{ color: "#8d9cc4" }}>No groups yet. Create one below.</p>}
      </div>
      {error && <p role="alert" style={{ padding: "0 14px", color: "#ff8a8a" }}>{error}</p>}
      <div style={bar}>
        <input style={box} value={text} maxLength={current ? 2000 : 40} placeholder={current ? "Message" : "New group name"} onChange={e => setText(e.target.value)} />
        <button style={button} onClick={async () => { if (await post(current ? "send" : "create", text)) setText(""); }}>{current ? "Send" : "Create"}</button>
      </div>
    </div>
  );
}
