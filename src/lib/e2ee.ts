/**
 * CRYO E2EE identity foundation.
 * Private ECDH keys are non-extractable CryptoKey objects stored in IndexedDB.
 */
export type PublicIdentity = { userId: string; keyId: string; publicKey: JsonWebKey };
export type KeyEnvelope = { ephemeralPublicKey: JsonWebKey; salt: string; nonce: string; wrappedKey: string; recipientKeyId: string };
export type EncryptedPayload = {
  version: 1; messageId: string; nonce: string; ciphertext: string;
  senderKeyId: string; recipientKeyId: string; envelopes: Record<string, KeyEnvelope>;
};

const DB_NAME = "cryo-e2ee";
const STORE = "identities";
const TRUST_STORE = "trusted-peers";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
type StoredIdentity = { userId: string; keyId: string; publicKey: JsonWebKey; privateKey: CryptoKey };

function openKeyDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "userId" });
      if (!request.result.objectStoreNames.contains(TRUST_STORE)) request.result.createObjectStore(TRUST_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open secure key storage."));
  });
}
async function readIdentity(userId: string): Promise<StoredIdentity | null> {
  const db = await openKeyDatabase();
  return new Promise<StoredIdentity | null>((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(userId);
    request.onsuccess = () => resolve((request.result as StoredIdentity | undefined) || null);
    request.onerror = () => reject(request.error || new Error("Could not read the local encryption key."));
  }).finally(() => db.close());
}
async function saveIdentity(identity: StoredIdentity): Promise<void> {
  // Ask the browser not to evict the private key when storage runs low.
  void navigator.storage?.persist?.().catch(() => false);
  const db = await openKeyDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(identity);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not save the local encryption key."));
    tx.onabort = () => reject(tx.error || new Error("Secure key storage was interrupted."));
  }).finally(() => db.close());
}
function bufferSource(bytes: Uint8Array): ArrayBuffer { return Uint8Array.from(bytes).buffer; }
function base64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
export async function getKeyFingerprint(publicKey: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({ crv: publicKey.crv, kty: publicKey.kty, x: publicKey.x, y: publicKey.y });
  const digest = await crypto.subtle.digest("SHA-256", bufferSource(encoder.encode(canonical)));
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

/** Register only a first key. Existing keys are never silently replaced. */
export async function ensureIdentity(userId: string): Promise<PublicIdentity> {
  const [local, remote] = await Promise.all([readIdentity(userId), serverIdentity()]);
  if (local && remote) {
    if (local.keyId !== remote.keyId) throw new Error("Your local encryption key does not match this account. Do not reset it; old messages may become unreadable.");
    return remote;
  }
  if (remote && !local) throw new Error("This account already has an encryption key, but this device does not. Recovery is not available yet; use the original device.");
  const identity = local || await (async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) as CryptoKeyPair;
    const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
    return { userId, keyId: await getKeyFingerprint(publicKey), publicKey, privateKey: pair.privateKey };
  })();
  if (!local) await saveIdentity(identity);
  const response = await fetch("/api/keys", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keyId: identity.keyId, publicKey: identity.publicKey }),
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
function messageContext(messageId: string, senderId: string, recipientId: string): Uint8Array {
  return encoder.encode(JSON.stringify({ protocol: "CRYO-E2EE-v1", messageId, participants: [senderId, recipientId].sort() }));
}
async function makeEnvelope(contentKey: Uint8Array, recipient: PublicIdentity, senderId: string): Promise<KeyEnvelope> {
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) as CryptoKeyPair;
  const peerPublic = await crypto.subtle.importKey("jwk", recipient.publicKey, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: peerPublic }, ephemeral.privateKey, 256);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const wrappingKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: bufferSource(salt), info: bufferSource(encoder.encode(`CRYO-E2EE-v1|CEK|${senderId}|${recipient.userId}|${recipient.keyId}`)) },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt"],
  );
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await crypto.subtle.encrypt({ name: "AES-GCM", iv: bufferSource(nonce) }, wrappingKey, bufferSource(contentKey));
  return {
    ephemeralPublicKey: await crypto.subtle.exportKey("jwk", ephemeral.publicKey),
    salt: base64Url(salt), nonce: base64Url(nonce),
    wrappedKey: base64Url(new Uint8Array(wrapped)), recipientKeyId: recipient.keyId,
  };
}
export async function encryptMessage(
  plaintext: string, senderId: string, recipientId: string,
  sender: PublicIdentity, recipient: PublicIdentity,
): Promise<EncryptedPayload> {
  if (!plaintext || plaintext.length > 4000) throw new Error("Message must contain 1–4,000 characters.");
  const messageId = crypto.randomUUID();
  const rawContentKey = crypto.getRandomValues(new Uint8Array(32));
  const contentKey = await crypto.subtle.importKey("raw", rawContentKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: bufferSource(nonce), additionalData: bufferSource(messageContext(messageId, senderId, recipientId)) },
    contentKey, bufferSource(encoder.encode(plaintext)),
  );
  const [senderEnvelope, recipientEnvelope] = await Promise.all([
    makeEnvelope(rawContentKey, sender, senderId), makeEnvelope(rawContentKey, recipient, senderId),
  ]);
  rawContentKey.fill(0);
  return {
    version: 1, messageId, nonce: base64Url(nonce), ciphertext: base64Url(new Uint8Array(ciphertext)),
    senderKeyId: sender.keyId, recipientKeyId: recipient.keyId,
    envelopes: { [senderId]: senderEnvelope, [recipientId]: recipientEnvelope },
  };
}
export async function decryptMessage(
  payload: EncryptedPayload, viewerId: string, senderId: string, recipientId: string,
): Promise<string> {
  if (payload.version !== 1 || !payload.messageId || !payload.envelopes?.[viewerId]) throw new Error("Unsupported or incomplete encrypted message.");
  // A message you did not send was addressed to you.
  if (viewerId !== senderId) recipientId = viewerId;
  const local = await readIdentity(viewerId);
  if (!local) throw new Error("This device does not have the private encryption key for this account.");
  const envelope = payload.envelopes[viewerId];
  const expectedKeyId = viewerId === senderId ? payload.senderKeyId : payload.recipientKeyId;
  if (envelope.recipientKeyId !== local.keyId || expectedKeyId !== local.keyId) throw new Error("Encryption key changed. This message cannot be decrypted on this device.");
  const ephemeralPublic = await crypto.subtle.importKey("jwk", envelope.ephemeralPublicKey, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: ephemeralPublic }, local.privateKey, 256);
  const salt = fromBase64Url(envelope.salt);
  const material = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const wrappingKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: bufferSource(salt), info: bufferSource(encoder.encode(`CRYO-E2EE-v1|CEK|${senderId}|${viewerId}|${local.keyId}`)) },
    material, { name: "AES-GCM", length: 256 }, false, ["decrypt"],
  );
  const rawContentKey = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bufferSource(fromBase64Url(envelope.nonce)) }, wrappingKey, bufferSource(fromBase64Url(envelope.wrappedKey)),
  );
  const contentKey = await crypto.subtle.importKey("raw", rawContentKey, { name: "AES-GCM" }, false, ["decrypt"]);
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bufferSource(fromBase64Url(payload.nonce)), additionalData: bufferSource(messageContext(payload.messageId, senderId, recipientId)) },
    contentKey, bufferSource(fromBase64Url(payload.ciphertext)),
  );
  return decoder.decode(clear);
}


async function deleteIdentity(userId: string): Promise<void> {
  const db = await openKeyDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(userId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not clean up encryption self-test."));
    tx.onabort = () => reject(tx.error || new Error("Encryption self-test cleanup was interrupted."));
  }).finally(() => db.close());
}

/** Local cryptographic round-trip check; creates and removes temporary test identities. */
export async function runEncryptionSelfTest(): Promise<boolean> {
  const suffix = crypto.randomUUID();
  const senderId = "self-test-sender-" + suffix;
  const recipientId = "self-test-recipient-" + suffix;
  const createTestIdentity = async (userId: string): Promise<PublicIdentity> => {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) as CryptoKeyPair;
    const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const identity: StoredIdentity = { userId, keyId: await getKeyFingerprint(publicKey), publicKey, privateKey: pair.privateKey };
    await saveIdentity(identity);
    return { userId, keyId: identity.keyId, publicKey };
  };
  try {
    const sender = await createTestIdentity(senderId);
    const recipient = await createTestIdentity(recipientId);
    const sample = "CRYO encryption self-test " + suffix;
    const encrypted = await encryptMessage(sample, senderId, recipientId, sender, recipient);
    const [senderClear, recipientClear] = await Promise.all([
      decryptMessage(encrypted, senderId, senderId, recipientId),
      decryptMessage(encrypted, recipientId, senderId, recipientId),
    ]);
    if (senderClear !== sample || recipientClear !== sample) throw new Error("Encryption round-trip mismatch.");
    return true;
  } finally {
    await Promise.all([deleteIdentity(senderId), deleteIdentity(recipientId)]);
  }
}


/** Return null only when a peer has not enrolled an encryption identity yet. */
export async function getPublicIdentityIfRegistered(userId: string): Promise<PublicIdentity | null> {
  return serverIdentity(userId);
}


/** Locally remember a peer fingerprint only after the user compares it out-of-band. */
export async function isPeerFingerprintTrusted(ownerId: string, peerId: string, fingerprint: string): Promise<boolean> {
  const db = await openKeyDatabase();
  return new Promise<boolean>((resolve, reject) => {
    const request = db.transaction(TRUST_STORE, "readonly").objectStore(TRUST_STORE).get(`${ownerId}:${peerId}`);
    request.onsuccess = () => resolve(Boolean(request.result && request.result.fingerprint === fingerprint));
    request.onerror = () => reject(request.error || new Error("Could not read local verification status."));
  }).finally(() => db.close());
}

export async function trustPeerFingerprint(ownerId: string, peerId: string, fingerprint: string): Promise<void> {
  const db = await openKeyDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(TRUST_STORE, "readwrite");
    tx.objectStore(TRUST_STORE).put({ id: `${ownerId}:${peerId}`, ownerId, peerId, fingerprint, verifiedAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not save local verification status."));
    tx.onabort = () => reject(tx.error || new Error("Saving verification status was interrupted."));
  }).finally(() => db.close());
}
