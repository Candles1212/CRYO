# CRYO development roadmap

## Milestone 1 — Foundation (current)
- [x] Next.js + TypeScript app scaffold
- [x] CRYO visual identity and responsive auth UI
- [x] Supabase email/password sign-up and sign-in wiring
- [x] Email verification callback
- [x] Password recovery flow
- [ ] Create Supabase project and configure redirect URLs
- [ ] Verify auth flow against a real project

## Milestone 2 — Profiles and backend
- [ ] MongoDB Atlas connection using server-only credentials
- [ ] Supabase JWT validation in protected API routes
- [ ] Profile creation and unique username checks
- [ ] Avatar upload with safe file validation
- [ ] Rate limits and abuse controls

## Milestone 3 — Private messaging
- [ ] Conversation creation and membership checks
- [ ] WebSocket delivery and reconnect handling
- [ ] Client-side encrypted message envelopes
- [ ] Delivery/read receipts, replies, reactions, edit/delete
- [ ] Offline queue and pagination

## Milestone 4 — Groups and media
- [ ] Group conversations and invite links
- [ ] Roles, moderation, block/report
- [ ] Encrypted attachment workflow
- [ ] Search that does not require server-side plaintext indexing

## Milestone 5 — Push notifications
- [ ] Firebase project and FCM credentials
- [ ] Device token registration and rotation
- [ ] Generic notifications without message content
- [ ] Per-chat mute and notification preferences

## Milestone 6 — E2EE hardening and launch
- [ ] Choose and integrate a maintained Signal Protocol library
- [ ] Device linking and key-change warnings
- [ ] Security tests and independent review
- [ ] Load, accessibility, and mobile testing
- [ ] Android packaging and release preparation
