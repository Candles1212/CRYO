"use client";
import { useEffect, useState } from "react";

type Member = { authUserId: string; username: string; email?: string; role?: string };

export default function MemberKeys() {
  const [members, setMembers] = useState<Member[]>([]);
  const [note, setNote] = useState("Loading…");

  useEffect(() => {
    fetch("/api/admin/users", { cache: "no-store" }).then(async (r) => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setMembers(d.users.filter((m: Member) => m.role !== "admin"));
      setNote("");
    }).catch((e) => setNote(e.message));
  }, []);

  async function reset(member: Member) {
    if (!window.confirm(`Reset the chat key for @${member.username}? Their older messages may stay unreadable.`)) return;
    const r = await fetch(`/api/admin/keys?userId=${encodeURIComponent(member.authUserId)}`, { method: "DELETE" });
    const d = await r.json();
    setNote(r.ok ? `Done. Ask @${member.username} to reload CRYO.` : d.error);
  }

  return (
    <main style={{ padding: 20, maxWidth: 520, margin: "0 auto" }}>
      <a href="/admin">← Admin</a>
      <h1>Member chat keys</h1>
      {note && <p>{note}</p>}
      {members.map((m) => (
        <p key={m.authUserId} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <span>@{m.username}</span>
          <button className="small-action" onClick={() => reset(m)}>Reset key</button>
        </p>
      ))}
    </main>
  );
}
