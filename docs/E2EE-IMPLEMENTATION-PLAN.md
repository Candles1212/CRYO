# CRYO End-to-End Encryption (E2EE) — Phase 2 Plan

## Current security state

CRYO currently stores message text in MongoDB as plaintext. Supabase authenticates accounts, while the CRYO API reads and writes messages. HTTPS protects traffic in transit, but database operators and anyone with database read access can read message contents. This is not end-to-end encryption.

## Phase 2 goal

Move message-content encryption to the clients so that MongoDB and CRYO application servers only receive ciphertext and the minimum routing metadata required to deliver messages. Supabase remains the identity provider; MongoDB remains the message store; Firebase/Web Push remains notification transport.

## Proposed protocol (versioned)

- Use browser Web Crypto APIs; no custom cryptographic primitives.
- Use ECDH P-256 for key agreement, HKDF-SHA-256 for key derivation, and AES-256-GCM for authenticated encryption.
- Generate a random content-encryption key (CEK) per message.
- Encrypt the message body with AES-GCM using a fresh 96-bit nonce and authenticated context containing the protocol version, conversation participants, and message identifier.
- Wrap the CEK separately for each conversation participant using ephemeral ECDH + HKDF + AES-GCM. Store each recipient envelope alongside the ciphertext so both sender and recipient can decrypt.
- Publish only public identity keys to MongoDB. Private identity keys must remain client-side and must never be sent to CRYO APIs.
- Persist private keys in browser IndexedDB as non-extractable CryptoKey objects. A future encrypted export/backup flow must be designed before multi-device recovery is advertised.
- Include a protocol version and key identifier in every encrypted message to support rotation and future algorithm migration.

## Required implementation stages

1. **Key lifecycle:** create, persist, publish, retrieve, rotate, and revoke public identity keys. Handle missing keys, changed devices, and account recovery explicitly.
2. **Encrypted message envelope:** add strict schema validation for ciphertext, nonce, version, sender envelope, recipient envelope, and key IDs. Reject plaintext writes once encrypted mode is enabled for a conversation.
3. **Client integration:** encrypt before POST; decrypt after GET; keep plaintext only in component memory; clear drafts and decrypted caches on sign-out or conversation switch.
4. **Feature compatibility:** implement encrypted edits and replies; keep reactions, read receipts, timestamps, and delivery metadata content-free. Remove plaintext reply snippets and notification previews.
5. **Migration:** preserve old messages as clearly marked legacy plaintext records; never pretend they are encrypted. Provide a user-visible migration/retention decision before any destructive conversion.
6. **Verification:** add known-answer crypto tests, tamper tests, wrong-key tests, two-account browser tests, key-loss tests, and API tests confirming no plaintext reaches MongoDB.
7. **Rollout:** keep E2EE behind a per-conversation feature flag until key registration, decryption, and legacy-message behavior are tested. Enable by default only after the full verification suite passes.

## Security and UX requirements

- Never log message bodies, private keys, CEKs, decrypted content, or key material.
- Push notifications must say only that a new CRYO message arrived; never include message text.
- Do not silently overwrite a user's existing key. Key changes must be visible and trigger a safety warning.
- If a user loses their private key, old messages cannot be recovered unless an explicitly designed encrypted backup exists. Explain this before enabling E2EE.
- Do not claim protection against compromised devices, screenshots, malicious browser extensions, or a recipient copying message content.
- Avoid implementing a home-grown protocol shortcut. Review the complete protocol and test vectors before production activation.

## Acceptance criteria

- MongoDB message documents contain ciphertext and envelopes, not message plaintext or plaintext reply snippets.
- Server APIs cannot decrypt message content.
- Sender and recipient can decrypt the same message on their registered device.
- Altered ciphertext, nonce, envelope, or authenticated context fails closed.
- Existing conversations remain usable during a staged migration and legacy content is labeled accurately.
- No E2EE badge or claim is shown until all acceptance criteria pass.
