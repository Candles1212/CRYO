"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import NotificationSettings from "@/components/notification-settings";
import { createClient } from "@/lib/supabase/client";
import { resetMyEncryptionKey } from "@/components/key-reset";
import { reportDeviceEncryptionTest } from "@/lib/device-test";
import s from "./chat.module.css";
import { decryptMessage, encryptMessage, ensureIdentity, getKeyFingerprint, getPublicIdentity, getPublicIdentityIfRegistered, isPeerFingerprintTrusted, trustPeerFingerprint, runEncryptionSelfTest, type EncryptedPayload } from "@/lib/e2ee";

type Person = { authUserId: string; username: string; nickname?: string; avatarDataUrl?: string | null; encrypted?: EncryptedPayload | null; lastSenderId?: string; lastMessage?: string; lastMessageAt?: string };
type Msg = { id: string; senderId: string; text: string; encrypted?: EncryptedPayload | null; replyTo?: string; createdAt: string; read: boolean; edited: boolean; deleted: boolean; replyText: string; reactions: string[] };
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
const label = (p: Person) => p.nickname || "@" + p.username;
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
  const [showVerification, setShowVerification] = useState(false);
  const [cryptoTest, setCryptoTest] = useState("");
  const [verificationCodes, setVerificationCodes] = useState<{ mine: string; peer: string; rawPeer: string } | null>(null);
  const [peerVerified, setPeerVerified] = useState(false);
  const [tab, setTab] = useState<"chats" | "profile">("chats");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [my, setMy] = useState<{ authUserId: string; username: string; email: string; role: string; avatarDataUrl?: string | null } | null>(null);
  const [showProfileSetup, setShowProfileSetup] = useState(false);
  const [profileUsername, setProfileUsername] = useState("");
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [myFingerprint, setMyFingerprint] = useState("");
  const [deviceVerified, setDeviceVerified] = useState<boolean | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ startX: number; startY: number; timer: number | null; long: boolean; element: HTMLDivElement; indicator: HTMLSpanElement | null; horizontal: boolean } | null>(null);
  const skipClick = useRef(false);
  function clearGestureTimer(g: NonNullable<typeof gesture.current>) {
    if (g.timer !== null) window.clearTimeout(g.timer);
    g.timer = null;
  }
  function messagePointerDown(e: React.PointerEvent<HTMLDivElement>, message: Msg) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const element = e.currentTarget;
    const g = { startX: e.clientX, startY: e.clientY, timer: null as number | null, long: false, element, indicator: null as HTMLSpanElement | null, horizontal: false };
    gesture.current = g;
    try { element.setPointerCapture(e.pointerId); } catch {}
    g.timer = window.setTimeout(() => {
      if (gesture.current !== g || g.horizontal) return;
      g.long = true;
      skipClick.current = true;
      setPicked(message);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 480);
  }
  function showSwipeIndicator(g: NonNullable<typeof gesture.current>, direction: "reply" | "actions", progress: number) {
    if (!g.indicator) {
      const badge = document.createElement("span");
      badge.setAttribute("aria-hidden", "true");
      Object.assign(badge.style, {
        position: "absolute", top: "50%", width: "30px", height: "30px",
        display: "grid", placeItems: "center", borderRadius: "50%",
        color: "#fff", fontSize: "17px", fontWeight: "700",
        background: "linear-gradient(145deg,#1687ff,#0756b7)",
        boxShadow: "0 5px 16px rgba(0,113,255,.3)",
        pointerEvents: "none", zIndex: "2", opacity: "0",
        transition: "opacity 50ms linear, transform 50ms linear"
      });
      g.element.appendChild(badge);
      g.indicator = badge;
    }
    const badge = g.indicator;
    badge.textContent = direction === "reply" ? "↩" : "⋯";
    badge.style.left = direction === "reply" ? "-38px" : "auto";
    badge.style.right = direction === "actions" ? "-38px" : "auto";
    badge.style.opacity = String(progress);
    badge.style.transform = `translateY(-50%) scale(${.65 + progress * .35})`;
    badge.style.background = direction === "reply" ? "linear-gradient(145deg,#1687ff,#0756b7)" : "linear-gradient(145deg,#53627c,#28364e)";
  }
  function finishSwipe(g: NonNullable<typeof gesture.current>) {
    const element = g.element;
    element.style.transition = "transform 260ms cubic-bezier(.2,.85,.25,1.15), filter 220ms ease";
    element.style.transform = "translate3d(0,0,0) scale(1)";
    element.style.filter = "";
    if (g.indicator) {
      g.indicator.style.opacity = "0";
      window.setTimeout(() => g.indicator?.remove(), 280);
    }
    window.setTimeout(() => { element.style.transition = ""; }, 280);
  }
  function messagePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.element !== e.currentTarget || g.long) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      clearGestureTimer(g);
      g.horizontal = true;
      const limited = Math.max(-112, Math.min(112, dx));
      const progress = Math.min(1, Math.abs(limited) / 78);
      // Direct JavaScript transform follows the pointer on every move.
      g.element.style.transition = "none";
      g.element.style.transform = `translate3d(${limited}px,0,0) scale(${1 - progress * .015})`;
      g.element.style.filter = "brightness(1.08)";
      showSwipeIndicator(g, limited > 0 ? "reply" : "actions", progress);
    } else if (Math.abs(dy) > 12) {
      clearGestureTimer(g);
    }
  }
  function messagePointerUp(e: React.PointerEvent<HTMLDivElement>, message: Msg) {
    const g = gesture.current;
    if (!g || g.element !== e.currentTarget) return;
    clearGestureTimer(g);
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const accepted = !g.long && g.horizontal && Math.abs(dx) > 62 && Math.abs(dx) > Math.abs(dy) * 1.2;
    finishSwipe(g);
    if (accepted) {
      skipClick.current = true;
      if (dx > 0) { setReply(message); setEditing(""); setPicked(null); }
      else setPicked(message);
      if (navigator.vibrate) navigator.vibrate(8);
    }
    gesture.current = null;
  }
  function messagePointerCancel() {
    const g = gesture.current;
    if (!g) return;
    clearGestureTimer(g);
    finishSwipe(g);
    gesture.current = null;
  }
  function messageClick(message: Msg) {
    if (skipClick.current) { skipClick.current = false; return; }
    setPicked(picked?.id === message.id ? null : message);
  }
  const typedAt = useRef(0);
  const show = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong.");

  const load = useCallback(async () => {
    setStatus(await api("/api/presence" + (peer ? "?with=" + peer.authUserId : "")));
    if (!peer) {
      const list = await api("/api/conversations");
      return setRecent(await Promise.all((list.conversations as Person[]).map(async (p) => {
        if (!p.encrypted || !p.lastSenderId) return p;
        try {
          return { ...p, lastMessage: await decryptMessage(p.encrypted, list.me, p.lastSenderId, p.authUserId) };
        } catch {
          return { ...p, lastMessage: "🔒 Encrypted message" };
        }
      })));
    }
    const d = await api("/api/chat?with=" + peer.authUserId);
    setMe(d.me);
    const ownIdentity = await ensureIdentity(d.me);
    const peerIdentity = await getPublicIdentityIfRegistered(peer.authUserId);
    if (peerIdentity) {
      const [mineFingerprint, peerFingerprint] = await Promise.all([getKeyFingerprint(ownIdentity.publicKey), getKeyFingerprint(peerIdentity.publicKey)]);
      setVerificationCodes({ mine: mineFingerprint.match(/.{1,4}/g)?.join(" ") || mineFingerprint, peer: peerFingerprint.match(/.{1,4}/g)?.join(" ") || peerFingerprint, rawPeer: peerFingerprint });
      setPeerVerified(await isPeerFingerprintTrusted(d.me, peer.authUserId, peerFingerprint));
    } else {
      setVerificationCodes(null);
      setPeerVerified(false);
    }
    const decoded = await Promise.all((d.messages as Msg[]).map(async (message) => {
      if (!message.encrypted || message.deleted) return message;
      try {
        const otherId = message.senderId === d.me ? peer.authUserId : message.senderId;
        return { ...message, text: await decryptMessage(message.encrypted, d.me, message.senderId, otherId) };
      } catch {
        return { ...message, text: "🔒 Unable to decrypt on this device" };
      }
    }));
    setMessages(decoded.map(message => ({
      ...message,
      replyText: message.replyTo ? (decoded.find(item => item.id === message.replyTo)?.text || "") : message.replyText,
    })));
  }, [peer]);

  useEffect(() => {
    load().catch(show);
    const timer = window.setInterval(() => load().catch(() => {}), 3000);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => { end.current?.scrollIntoView(); }, [messages.length]);
  useEffect(() => { api("/api/profile").then(async d => { setMy(d.profile); if (d.profile?.authUserId) { setMe(d.profile.authUserId); const identity = await ensureIdentity(d.profile.authUserId); const fingerprint = await getKeyFingerprint(identity.publicKey); setMyFingerprint(fingerprint); reportDeviceEncryptionTest(fingerprint).then(setDeviceVerified); } }).catch(show); }, []);

  function search(value: string) {
    setQuery(value);
    if (value.trim().length < 2) return setFound([]);
    api("/api/users/search?q=" + encodeURIComponent(value.trim())).then(d => setFound(d.users)).catch(show);
  }

  async function open(p: Person | null) {
    setPeer(p); setMessages([]); setQuery(""); setFound([]); setDraft(""); setFind(null); setPicked(null); setReply(null); setEditing(""); setSmiles(false); setError("");
    if (p && forward) { setDraft(forward); setForward(""); }
  }

  async function sendEncrypted(to: string, text: string, replyTo?: string) {
    const sender = await ensureIdentity(me);
    const recipient = await getPublicIdentity(to);
    const encrypted = await encryptMessage(text, me, to, sender, recipient);
    await api("/api/chat", "POST", { to, encrypted, replyTo });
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
      if (editing) {
        const sender = await ensureIdentity(me);
        const recipient = await getPublicIdentity(peer.authUserId);
        const encrypted = await encryptMessage(text, me, peer.authUserId, sender, recipient);
        await api("/api/chat", "PATCH", { id: editing, action: "edit", encrypted });
      } else await sendEncrypted(peer.authUserId, text, reply?.id);
      setReply(null); setEditing(""); setError(""); await load();
    } catch (e) { setDraft(text); show(e); }
  }

  async function rename() {
    if (!peer) return;
    const name = window.prompt(`Save a name for @${peer.username} (leave empty to remove)`, peer.nickname || "");
    if (name === null) return;
    try {
      await api("/api/contacts", "PUT", { peerId: peer.authUserId, name: name.trim() });
      setPeer({ ...peer, nickname: name.trim() });
      setFound([]);
    } catch (e) { show(e); }
  }

  async function resetOwnKey() {
    if (!my) return;
    if (!window.confirm("Reset your encryption key? Older messages will not be readable on this device, and your other devices will need a reset too.")) return;
    setCryptoTest("Resetting encryption key…");
    try { await resetMyEncryptionKey(my.authUserId); window.location.reload(); } catch (e) { setCryptoTest(e instanceof Error ? e.message : "Key reset failed."); }
  }

  async function signOut() {
    await createClient().auth.signOut();
    window.location.href = "/";
  }

  const avatar = (p: { username: string; nickname?: string; avatarDataUrl?: string | null }) => <span className={s.avatar}>{p.avatarDataUrl ? <img src={p.avatarDataUrl} alt="" /> : (p.nickname || p.username).slice(0, 1).toUpperCase()}</span>;

  async function chooseProfilePhoto(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Choose an image file.");
    if (file.size > 8 * 1024 * 1024) return setError("Choose an image smaller than 8 MB.");
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read that image."));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("That image could not be opened."));
          img.onload = () => {
            const canvas = document.createElement("canvas");
            const scale = Math.min(1, 320 / Math.max(img.width, img.height));
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) return reject(new Error("Image processing is unavailable."));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.78));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });
      if (data.length > 450000) throw new Error("This photo is too large. Choose another image.");
      setProfilePhoto(data);
      setError("");
    } catch (e) { show(e); }
  }

  async function saveProfileSetup() {
    if (!my) return;
    setProfileSaving(true);
    try {
      const data = await api("/api/profile", "POST", { username: profileUsername, avatarDataUrl: profilePhoto ?? my.avatarDataUrl ?? null });
      setMy({ ...my, username: data.username, avatarDataUrl: data.avatarDataUrl ?? my.avatarDataUrl ?? null });
      setRecent(items => items.map(p => p.authUserId === my.authUserId ? { ...p, username: data.username, avatarDataUrl: data.avatarDataUrl ?? p.avatarDataUrl } : p));
      setFound(items => items.map(p => p.authUserId === my.authUserId ? { ...p, username: data.username, avatarDataUrl: data.avatarDataUrl ?? p.avatarDataUrl } : p));
      setShowProfileSetup(false);
      setProfilePhoto(null);
      setError("Profile updated successfully.");
    } catch (e) { show(e); }
    finally { setProfileSaving(false); }
  }

  if (!peer) {
    const searching = query.trim().length >= 2;
    const list = searching ? found : recent.filter(p => !onlyUnread || status.unread[p.authUserId]);
    return (
      <main className={s.app}>
        <header className={s.bar}><img className={s.logo} src="/favicon.svg" alt="CRYO" /><button className={s.homeAvatar} onClick={() => { setProfileUsername(my?.username || ""); setProfilePhoto(null); setError(""); setShowProfileSetup(true); }} aria-label="Set up profile" title="Profile setup">{my ? avatar(my) : "👤"}</button></header>
        {showProfileSetup ? (
          <div className={s.profile}>
            <div className="profile-heading">
              <span className="profile-eyebrow">YOUR ACCOUNT</span>
              <h2>Set up your profile</h2>
              <p>Choose a profile photo and username.</p>
            </div>
            <button type="button" className={s.photoPicker} onClick={() => photoInput.current?.click()}>
              {profilePhoto || my?.avatarDataUrl ? <img src={profilePhoto || my?.avatarDataUrl || ""} alt="Profile preview" /> : <span>{my ? my.username.slice(0,1).toUpperCase() : "👤"}</span>}
              <small>Change profile photo</small>
            </button>
            <input ref={photoInput} type="file" accept="image/*" hidden onChange={e => chooseProfilePhoto(e.target.files?.[0])} />
            <label className={s.profileLabel}>Username</label>
            <input className={s.profileInput} value={profileUsername} onChange={e => setProfileUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0,20))} placeholder="your_username" maxLength={20} />
            <small className={s.profileHint}>3–20 characters · letters, numbers and underscore</small>
            <button className={s.profileSave} onClick={saveProfileSetup} disabled={profileSaving}>{profileSaving ? "Saving…" : "Save profile"}</button>
            <button className={s.profileCancel} onClick={() => { setShowProfileSetup(false); setProfilePhoto(null); }}>Cancel</button>
          </div>
        ) : tab === "profile" ? (
          <div className={s.profile}>
            <div className="profile-heading">
              <span className="profile-eyebrow">YOUR ACCOUNT</span>
              <h2>Profile &amp; Security</h2>
              <p>Manage your identity, device encryption and private alerts.</p>
            </div>

            <section className="profile-card profile-security-card">
              <div className="profile-card-title"><span className="profile-card-icon">⌑</span><div><strong>End-to-end encryption</strong><small>Your private identity is stored on this device.</small></div><span className="profile-active">ACTIVE</span></div>
              {my?.role === "admin"
                ? <div className="profile-key"><small>YOUR DEVICE KEY FINGERPRINT</small><code>{myFingerprint ? (myFingerprint.match(/.{1,4}/g)?.join(" ") || myFingerprint) : "Preparing device identity…"}</code></div>
                : <div className="profile-key"><small>DEVICE ENCRYPTION TEST</small><code>{deviceVerified === null ? "Checking this device…" : deviceVerified ? "✓ Passed" : "Not verified by admin"}</code></div>}
              {my?.role === "admin" && <>
                <button className="small-action" onClick={async () => { setCryptoTest("Testing encryption on this device…"); try { await runEncryptionSelfTest(); setCryptoTest("Encryption self-test passed on this device."); } catch (e) { setCryptoTest(e instanceof Error ? e.message : "Encryption test failed."); } }}>◇ Verify device encryption</button>
                <button className="small-action" onClick={resetOwnKey}>↻ Reset my encryption key</button>
                {cryptoTest && <p className="profile-feedback" role="status">{cryptoTest}</p>}
              </>}
            </section>

            <section className="profile-card profile-preferences">
              <div className="profile-setting">
                <div><strong>Push notifications</strong><small>Private alerts without message previews</small></div>
                <NotificationSettings />
              </div>
              <div className="profile-setting">
                <div><strong>Read receipts</strong><small>Show when a message has been read</small></div>
                <span className="profile-setting-value">Enabled in chats</span>
              </div>
            </section>

            {my?.role === "admin" && <button className="small-action profile-admin-link" onClick={() => { window.location.href = "/admin"; }}>Open admin control center →</button>}
            <button className="danger-action" onClick={signOut}>↗ Sign out of CRYO</button>
          </div>
        ) : (
          <>
            {forward && <button className={s.day} onClick={() => setForward("")}>Choose a chat to forward to ✕</button>}
            <input className={s.search} value={query} onChange={e => search(e.target.value)} placeholder="Search or start a new chat" />
            <div className={s.tabs}>
              <button className={onlyUnread ? undefined : s.on} onClick={() => setOnlyUnread(false)}>All</button>
              <button className={onlyUnread ? s.on : undefined} onClick={() => setOnlyUnread(true)}>Unread {Object.keys(status.unread).length || ""}</button>
            </div>
            <div className={s.list}>
              {list.map(p => (
                <button className={s.row} key={p.authUserId} onClick={() => open(p)}>
                  {avatar(p)}
                  <span className={s.copy}><strong>{label(p)}</strong><small>{searching ? "Tap to chat" : p.lastMessage || "Message deleted"}</small></span>
                  {!searching && p.lastMessageAt && <span className={s.meta}>{clock(p.lastMessageAt)}<br />{status.unread[p.authUserId] ? <span className={s.badge}>{status.unread[p.authUserId]}</span> : null}</span>}
                </button>
              ))}
              {!list.length && <p className={s.empty}>{searching ? "No members found." : onlyUnread ? "No unread chats." : "Search a username to start chatting."}</p>}
            </div>
          </>
        )}
        {error && <p className={s.empty}>{error}</p>}
        {!showProfileSetup && <nav className={s.nav}>
          <button className={tab === "chats" ? s.on : undefined} onClick={() => setTab("chats")}>💬 Chats</button>
          <button className={tab === "profile" ? s.on : undefined} onClick={() => setTab("profile")}>👤 Profile</button>
        </nav>}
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
        <span className={s.who} onClick={rename} title="Save a name"><strong>{label(peer)} ✏️</strong><small>{peer.nickname ? `@${peer.username} ` : ""}{seen}</small></span>
        {my?.role === "admin" && <button className={s.icon} onClick={() => setShowVerification(!showVerification)} aria-label="Verify encryption keys">🔐</button>}
        <button className={s.icon} onClick={() => setFind(find === null ? "" : null)}>🔍</button>
      </header>
      {showVerification && my?.role === "admin" && <div className={s.tools} style={{ display: "block", overflowWrap: "anywhere" }}>
        <strong>Encryption safety numbers</strong>
        <p>Compare these codes with {peer.username} using a separate trusted channel. If they do not match on both devices, do not send sensitive messages.</p>
        <p><strong>{peerVerified ? "✓ This device trusts the current peer fingerprint" : "Not verified on this device"}</strong></p>
        {verificationCodes?.rawPeer && <button onClick={async () => { try { await trustPeerFingerprint(me, peer.authUserId, verificationCodes.rawPeer); setPeerVerified(true); setError(""); } catch (e) { show(e); } }}>I compared the codes and they match</button>}
        <small>Your code</small><p>{verificationCodes?.mine || "Not registered yet"}</p>
        <small>@{peer.username}&apos;s code</small><p>{verificationCodes?.peer || "Not registered yet"}</p>
        <button onClick={() => setShowVerification(false)}>Close</button>
      </div>}
      {find !== null && <input autoFocus className={s.search} value={find} onChange={e => setFind(e.target.value)} placeholder="Search in chat" />}
      <div className={s.feed}>
        {shown.map((m, i) => (
          <div key={m.id} style={{ display: "contents" }}>
            {(i === 0 || day(shown[i - 1].createdAt) !== day(m.createdAt)) && <span className={s.day}>{day(m.createdAt)}</span>}
            <div className={m.senderId === me ? `${s.msg} ${s.mine}` : s.msg} onPointerDown={e => !m.deleted && messagePointerDown(e, m)} onPointerMove={messagePointerMove} onPointerUp={e => messagePointerUp(e, m)} onLostPointerCapture={messagePointerCancel} onPointerCancel={messagePointerCancel} onContextMenu={e => { e.preventDefault(); if (!m.deleted) setPicked(m); }} onClick={() => !m.deleted && messageClick(m)}>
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
