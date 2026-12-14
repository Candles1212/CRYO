"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Downscale to a 256px square so the photo stays small in the database.
async function square(file: File) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL("image/jpeg", 0.8);
}

function paint(el: HTMLElement | null | undefined, url: string) {
  if (!el || el.dataset.photo === url) return;
  el.dataset.photo = url;
  const image = new Image();
  image.onload = () => Object.assign(el.style, { backgroundImage: `url("${url}")`, backgroundSize: "cover", color: "transparent" });
  image.src = url;
}

export default function Me() {
  const [spot, setSpot] = useState<HTMLElement | null>(null);
  const [username, setUsername] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    const ids = new Map<string, string>();
    const asked = new Set<string>();
    const remember = (people: { authUserId: string; username: string; nickname?: string }[] = []) =>
      people.forEach(p => ids.set(p.nickname || "@" + p.username, p.authUserId));
    const apply = () => {
      setSpot(document.querySelector<HTMLElement>("main .profile-heading")?.parentElement ?? null);
      paint(document.querySelector<HTMLElement>("header > .x-me"), "/api/avatar");
      paint(document.querySelector<HTMLElement>(".profile-identity > span"), "/api/avatar");
      document.querySelectorAll<HTMLElement>("main > input + div + div > button").forEach(row => {
        const name = row.querySelector("strong")?.textContent || "";
        const id = ids.get(name);
        if (id) paint(row.querySelector<HTMLElement>(":scope > span"), "/api/avatar?id=" + encodeURIComponent(id));
        else if (name.replace("@", "").length > 1 && !asked.has(name)) {
          asked.add(name);
          fetch("/api/users/search?q=" + encodeURIComponent(name.replace("@", ""))).then(r => r.json()).then(d => { remember(d.users); apply(); }).catch(() => {});
        }
      });
    };
    fetch("/api/conversations", { cache: "no-store" }).then(r => r.json()).then(d => { remember(d.conversations); apply(); }).catch(() => {});
    fetch("/api/profile", { cache: "no-store" }).then(r => r.json()).then(d => setUsername(d.profile?.username || "")).catch(() => {});
    const watch = new MutationObserver(apply);
    watch.observe(document.body, { childList: true, subtree: true });
    apply();
    return () => watch.disconnect();
  }, []);

  async function send(url: string, method: string, body: object) {
    setNote("Saving…");
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) return setNote(result.error || "Could not save.");
      window.location.reload();
    } catch { setNote("Could not save. Check your connection."); }
  }

  if (!spot) return null;
  const control = { display: "block", width: "100%", marginTop: 10, padding: 12, borderRadius: 12, border: "1px solid #1b2a4d", background: "#0d1730", color: "#fff" };
  return createPortal(
    <section className="profile-card" style={{ order: 0 }}>
      <strong>Profile photo</strong>
      <input type="file" accept="image/*" style={control} onChange={async e => {
        const file = e.target.files?.[0];
        if (file) try { await send("/api/avatar", "PUT", { photo: await square(file) }); } catch { setNote("That file could not be read as a photo."); }
      }} />
      <button style={control} onClick={() => send("/api/avatar", "PUT", { photo: "" })}>Remove photo</button>
      <strong style={{ display: "block", marginTop: 18 }}>Username</strong>
      <input style={control} value={username} maxLength={20} onChange={e => setUsername(e.target.value)} />
      <button style={{ ...control, background: "#0a66ff" }} onClick={() => send("/api/profile", "POST", { username })}>Save username</button>
      {note && <p role="status">{note}</p>}
    </section>, spot);
}
