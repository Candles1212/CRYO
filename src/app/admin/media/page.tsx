"use client";
import { useEffect, useState } from "react";

type Settings = { file: boolean; voice: boolean };

export default function MediaSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    fetch("/api/media/settings", { cache: "no-store" })
      .then(async r => { if (!r.ok) throw new Error(); setSettings(await r.json()); })
      .catch(() => setNote("Could not load settings. Please sign in again."));
  }, []);

  async function toggle(key: keyof Settings) {
    if (!settings) return;
    const next = { ...settings, [key]: !settings[key] };
    setNote("Saving…");
    try {
      const r = await fetch("/api/media", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setSettings(next);
      setNote("Saved");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not save.");
    }
  }

  return (
    <main style={{ maxWidth: 420, margin: "0 auto", padding: 20 }}>
      <a href="/admin">← Admin</a>
      <h1>Media controls</h1>
      {settings && ([["file", "Photos and files"], ["voice", "Voice messages"]] as const).map(([key, label]) => (
        <label key={key} style={{ display: "flex", justifyContent: "space-between", padding: "16px 0", fontSize: 18 }}>
          {label}
          <input type="checkbox" checked={settings[key]} onChange={() => toggle(key)} style={{ width: 24, height: 24 }} />
        </label>
      ))}
      <p role="status">{note}</p>
    </main>
  );
}
