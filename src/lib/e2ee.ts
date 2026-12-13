/**
 * CRYO E2EE identity foundation.
 *
 * Private ECDH keys are stored as non-extractable CryptoKey objects in IndexedDB.
 * They are never sent to the server. Only the public P-256 JWK is registered.
 */
export type PublicIdentity = {
  userId: string;
  keyId: string;
  publicKey: JsonWebKey;
};

const DB_NAME = "cryo-e2ee";
const STORE = "identities";
const DB_VERSION = 1;

type StoredIdentity = {
  userId: string;
  keyId: string;
  publicKey: JsonWebKey;
  privateKey: CryptoKey;
};

function openKeyDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "userId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open secure key storage."));
  });
}

async function readIdentity(userId: string): Promise<StoredIdentity | null> {
  const db = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(userId);
    request.onsuccess = () => resolve((request.result as StoredIdentity | undefined) || null);
    request.onerror = () => reject(request.error || new Error("Could not read the local encryption key."));
  }).finally(() => db.close());
}

async function saveIdentity(identity: StoredIdentity): Promise<void> {
  const db = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(identity);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not save the local encryption key."));
    tx.onabort = () => reject(tx.error || new Error("Secure key storage was interrupted."));
  }).finally(() => db.close());
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function fingerprint(publicKey: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({ crv: publicKey.crv, kty: publicKey.kty, x: publicKey.x, y: publicKey.y });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return base64Url(new Uint8Array(digest));
}

async function serverIdentity(userId?: string): Promise<PublicIdentity | null> {
  const url = userId ? `/api/keys?with=${encodeURIComponent(userId)}` : "/api/keys";
  const response = await fetch(url, { cache: "no-store" });
  if (response.status === 404) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not retrieve encryption identity.");
  return data.identity as PublicIdentity;
}

/** Register a new identity only when no server key exists; never silently replace a key. */
export async function ensureIdentity(userId: string): Promise<PublicIdentity> {
  const [local, remote] = await Promise.all([readIdentity(userId), serverIdentity()]);
  if (local && remote) {
    if (local.keyId !== remote.keyId) throw new Error("Your local encryption key does not match this account. Stop here; do not reset it, because old messages may become unreadable.");
    return remote;
  }
  if (remote && !local) {
    throw new Error("This account already has an encryption key, but this device does not. Key recovery is not available yet; use the original device to avoid losing access to encrypted messages.");
  }
  if (local && !remote) {
    const response = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keyId: local.keyId, publicKey: local.publicKey }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not register your encryption key.");
    return data.identity as PublicIdentity;
  }

  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  ) as CryptoKeyPair;
  const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const keyId = await fingerprint(publicKey);
  const identity: StoredIdentity = { userId, keyId, publicKey, privateKey: pair.privateKey };
  await saveIdentity(identity);

  const response = await fetch("/api/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keyId, publicKey }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not register your encryption key.");
  return data.identity as PublicIdentity;
}

export async function getPublicIdentity(userId: string): Promise<PublicIdentity> {
  const identity = await serverIdentity(userId);
  if (!identity) throw new Error("This member has not set up encryption on a device yet.");
  return identity;
}
