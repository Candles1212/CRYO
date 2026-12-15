"use client";
import { useEffect, useState } from "react";
import { getKeyFingerprint } from "@/lib/e2ee";

const STORE = "identities";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("cryo-e2ee", 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "userId" });
      if (!request.result.objectStoreNames.contains("trusted-peers")) request.result.createObjectStore("trusted-peers", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Admin only (enforced by the server): create a new key on this device and register it. */
export async function resetMyEncryptionKey(userId: string) {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) as CryptoKeyPair;
  const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const keyId = await getKeyFingerprint(publicKey);
  const db = await openDb();
  try {
    const response = await fetch("/api/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keyId, publicKey, reset: true }) });
    if (!response.ok) throw new Error((await response.json()).error || "Key reset failed.");
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ userId, keyId, publicKey, privateKey: pair.privateKey });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Shown only when this browser's private key is missing or out of date. */
export default function KeyReset() {
  const [userId, setUserId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const [profile, keys] = await Promise.all([fetch("/api/profile", { cache: "no-store" }), fetch("/api/keys", { cache: "no-store" })]);
      if (!profile.ok || !keys.ok) return;
      const me = (await profile.json()).profile;
      const id = me?.authUserId;
      setIsAdmin(me?.role === "admin");
      const remote = (await keys.json()).identity;
      if (!id || !remote) return;
      const db = await openDb();
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(id);
      request.onsuccess = () => { if (request.result?.keyId !== remote.keyId) setUserId(id); db.close(); };
    })().catch(() => {});
  }, []);

  async function reset() {
    if (!window.confirm("Reset your encryption key? Older messages will not be readable on this browser, and your other browsers will need a reset too.")) return;
    setBusy(true); setError("");
    try {
      await resetMyEncryptionKey(userId);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reset failed.");
      setBusy(false);
    }
  }

  if (!userId) return null;
  return (
    <div style={{ position: "fixed", left: 12, right: 12, top: "40%", zIndex: 50, padding: 16, borderRadius: 14, background: "#10233f", color: "#fff", textAlign: "center" }}>
      <p>This browser does not have your current chat key.</p>
      {isAdmin
        ? <button className="small-action" disabled={busy} onClick={reset}>{busy ? "Resetting…" : "Reset key and chat here"}</button>
        : <p>Ask the CRYO admin to reset your key.</p>}
      <button className="small-action" onClick={() => setUserId("")}>Not now</button>
      {error && <p>{error}</p>}
    </div>
  );
}
