# CRYO implementation plan

This plan tracks implementation work on the production application. A feature is complete only after its code is merged and its relevant tests pass.

## Product boundaries
- Keep Supabase responsible for authentication and account control.
- Keep MongoDB as the application database.
- Preserve end-to-end encryption: server and administrators must not gain access to plaintext message content or private keys.
- Keep web and Android experiences aligned.
- Do not add voice/video calls, groups, group creation, or duplicate admin/member settings.
- Do not modify the dedicated `UI` branch; it is reserved for the user's Stitch UI archive.

## Phase 0 — Baseline audit and release stability
- [ ] Inspect current main branch and recent feature branches before changing shared flows.
- [ ] Reproduce and fix Android blank-screen startup.
- [ ] Verify production Supabase sign-in, profile verification, and MongoDB access.
- [ ] Run lint, TypeScript, production build, and Android build checks.
- [ ] Confirm the production deployment and record its commit.

## Phase 1 — Messaging 2.0
- [ ] Message reactions.
- [ ] Reply and forward.
- [ ] Safe message editing and deletion.
- [ ] Delivery and read receipts with clear privacy controls.
- [ ] Client-side searchable conversation history without server-side plaintext indexing.
- [ ] Media gallery, document previews, and upload/download handling.
- [ ] Offline draft and retry queue.

## Phase 2 — Security and devices
- [ ] Linked-device inventory and remote session revocation.
- [ ] New-device login alerts and device authorization.
- [ ] Encryption identity/key-change warnings and reliable verification state.
- [ ] Recovery flow that never uploads private keys in plaintext.
- [ ] Security event history and rate-limited authentication.
- [ ] Verify push payloads contain no message text or sensitive metadata.

## Phase 3 — CRYO intelligence
- [ ] Opt-in AI conversation summaries with explicit user-initiated, locally decrypted input.
- [ ] Suggested replies and translation with clear privacy disclosure.
- [ ] Smart Inbox: priority and unread organization, without hidden content scanning.
- [ ] CRYO Vault: encrypted private notes/files with documented recovery limitations.

## Phase 4 — Administration and operations
- [ ] Live service health and freshness indicators.
- [ ] Member/device/session operational overview.
- [ ] Aggregate usage analytics that avoid exposing private message contents.
- [ ] Announcement centre improvements.
- [ ] Backup/restore status and retention monitoring.
- [ ] Audited, least-privilege administrative actions.

## Phase 5 — Release verification
- [ ] Web regression and accessibility tests.
- [ ] Android startup, login, file picker, notifications, biometric, and back-navigation tests.
- [ ] E2EE and authorization negative tests.
- [ ] Production smoke tests and deployment verification.
- [ ] Publish release notes and APK only after successful checks.

## Definition of done
A task is done only when its implementation exists, automated checks pass, relevant manual flows are verified, and the change is committed. Production deployment is reported separately from code completion.
