# CRYO

**Connect. Communicate. Stay Private.**

CRYO is a lightweight communication platform combining private messaging with simple community spaces.

## Current milestone
This first commit establishes the responsive Next.js application shell and Supabase email/password authentication UI.

## Planned architecture
- **Authentication:** Supabase Auth (email verification, password reset, sessions)
- **Application data:** MongoDB Atlas through authenticated server routes
- **Realtime:** WebSocket transport for message events
- **End-to-end encryption:** client-side encryption using a reviewed Signal Protocol implementation; private keys stay on user devices
- **Push notifications:** Firebase Cloud Messaging (FCM), with generic notification text only
- **Deployment:** Vercel

## Security principles
- Never expose MongoDB credentials, Supabase secret keys, or Firebase service credentials in browser code.
- Verify Supabase access tokens on every protected server request.
- Store ciphertext, not plaintext message bodies, in MongoDB.
- Do not claim E2EE until key management, identity verification, multi-device behavior, and security testing are complete.
- Push payloads must not contain message text or sensitive metadata.

## Local setup
1. Install Node.js 20.9+.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Add your Supabase project URL and publishable key.
5. Run `npm run dev`.

The MongoDB, FCM, realtime messaging, and E2EE services are planned integrations and are not active in this initial scaffold.
