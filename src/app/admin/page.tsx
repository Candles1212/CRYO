"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type Member = { authUserId: string; username: string; email?: string; suspended?: boolean };

export default function Admin() {
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");

  async function load() {
    const r = await fetch("/api/admin/users", { cache: "no-store" });
    const d = await r.json();
    if (r.ok) setMembers(d.users || []); else setError(d.error || "Admin access required.");
  }
  useEffect(() => { load(); }, []);

  async function toggle(m: Member) {
    const r = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: m.authUserId, suspended: !m.suspended }) });
    if (!r.ok) setError((await r.json()).error || "Could not update member.");
    await load();
  }

  return (
    <main className="admin-panel" style={{ maxWidth: 640, margin: "0 auto", padding: 14 }}>
      <p><Link href="/chat">← Back to chats</Link></p>
      <h2>Member management</h2>
      {error && <p className="message error">{error}</p>}
      <div className="member-list">
        {members.map(m => (
          <div className="member-row" key={m.authUserId}>
            <div><strong>@{m.username}</strong><small>{m.email}</small></div>
            {m.email?.toLowerCase() === "ahmedcottage@gmail.com" ? <span className="role-tag">ADMIN</span> : <button className={m.suspended ? "small-action" : "danger-action"} onClick={() => toggle(m)}>{m.suspended ? "Restore" : "Suspend"}</button>}
          </div>
        ))}
      </div>
    </main>
  );
}
