# CRYO architecture

## Trust boundaries
1. Supabase Auth verifies identity and manages email confirmation, sign-in, recovery, and sessions.
2. Next.js server routes validate the caller's Supabase access token before touching application data.
3. MongoDB Atlas stores profiles, conversations, membership metadata, encrypted message envelopes, and delivery metadata.
4. Clients encrypt message content before upload and decrypt only after download. The API must never receive plaintext message bodies.
5. Firebase Cloud Messaging delivers generic wake-up notifications. Notification payloads must not contain message text, attachments, or encryption keys.

## End-to-end encryption requirements
- Do not invent a cryptographic protocol or roll custom encryption.
- Select and pin a maintained Signal Protocol implementation after validating browser and Android support.
- Generate identity and session keys on-device; private keys must never be sent to MongoDB, Supabase, or FCM.
- Persist only public identity/pre-key material and encrypted message envelopes server-side.
- Add safety-number / QR identity verification, key-change warnings, device revocation, and recovery UX.
- Define multi-device key distribution and backup behavior before calling the product E2EE.
- Add interoperability tests, cryptographic test vectors, dependency review, and an external security audit before public launch.

## MongoDB collections (planned)
- users: Supabase user UUID, username, display name, avatar reference, createdAt.
- conversations: participant IDs, type, createdAt, lastActivityAt.
- memberships: conversationId, userId, role, joinedAt, mutedUntil.
- messages: conversationId, senderId, ciphertext, nonce/header, key/session reference, attachment references, timestamps, delivery metadata.
- devices: userId, deviceId, public identity key, signed pre-key, one-time pre-keys, revokedAt.

Never store plaintext message content, passwords, Supabase tokens, or private encryption keys in these collections.

## FCM
Send a data-only or generic notification such as "New message" plus an opaque conversation identifier. The app fetches ciphertext after authenticating. Respect platform notification permission and user mute settings.

## Current implementation status
The initial commit includes the responsive app shell and Supabase browser auth flow. MongoDB, realtime messaging, Signal Protocol, and FCM are not yet connected.
