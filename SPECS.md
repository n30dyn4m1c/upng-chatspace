# SPECS: UPNG Chatspace — security, quality and moderation update

## Goal
Make the live UPNG Chatspace (anonymous, ephemeral campus chat) safe to grow. The server (Firestore rules) must enforce every privacy and access promise the app makes. Add tests, lint and CI gates. Bring dependencies up to date. Add a small admin view for moderation. Everything must still run on the free Spark plan.

## Why
- Students and staff at UPNG use it. The core promise is "nobody knows who's who" and "only UPNG accounts". Right now the browser enforces both promises, not the server, so a user can get past them with the Firebase SDK and the public config.
- Priorities, in order: **privacy of real identities > access control > correctness > maintainability > new features.**
- Users are on low-bandwidth campus networks and cheap phones. Don't make the bundle bigger without a reason.

## Current state (review of commit 9ea3f1f, Aug 2026)
- React 18 + TypeScript + Vite 5 PWA, Firebase JS SDK 10 (Auth with Google, Firestore). Hosted on Firebase Hosting, project `upng-chatspace`.
- Key files: `src/context/UserContext.tsx` (domain check, ban check, handle rotation), `src/pages/Terminal.tsx` (live queries, sending, commands), `src/utils/commandParser.ts`, `firestore.rules`, `functions/src/index.ts` (optional and not deployed, because the app is on Spark), `vite.config.ts`, `.github/workflows/firebase-deploy.yml` (a push to `master` deploys hosting and rules).
- `npm run build` passes. There are **no tests, no linter and no CI checks** before deploy. `npm audit` reports 17 vulnerabilities (2 critical, 3 high).

### Problems found (each must be fixed)
1. **Deanonymisation:** `users/{uid}` allows any signed-in user to read it. These docs hold `email` and the current `handle`, and every message stores `uid`. Anyone can map a handle to an email.
2. **Linkable identities:** messages store a stable `uid`, so a person's rotated handles can be linked across sessions. This breaks the "new identity every login" promise.
3. **Domain check is client-only:** the rules never check `request.auth.token.email`, so any Google account can read and write through the SDK.
4. **Ban is client-only:** a banned user can still post through the SDK.
5. **Handle spoofing:** the message create rule doesn't check `handle`. Anyone can post as any handle, or with `type: 'system'` to fake system notices.
6. **Message fields are only partly checked:** `timestamp`, `type`, `reported` and the lower bound of `expiresAt` are not validated. Unknown extra fields are allowed.
7. **Poll tampering:** the vote rule checks `voters`, but not that exactly one counter goes up by exactly 1. Poll create doesn't force zero counters, an empty `voters` list, or a capped `expiresAt`.
8. **Rate limit is client-only** (2 s cooldown). Flood auto-ban needs Cloud Functions (Blaze only), so it never runs.
9. **Users can rewrite their own `email`/`createdAt`.** The update rule only protects `banned`.
10. **No moderation tooling:** reports and suggestions can't be read by anyone except through the console.
11. `functions/` uses the v1 API on Node 18, which is end-of-life. Its flood check relies on `messages.uid`.

## Constraints
- **Spark plan only.** Don't add anything that needs Blaze: no deployed Cloud Functions, no Cloud Scheduler, no custom claims set by a server. Enforce everything in `firestore.rules` and the client.
- Keep the Firebase project, web config in `src/firebase.ts`, hosting setup and the `/__/` `navigateFallbackDenylist` in `vite.config.ts` unchanged. The comment there explains why it matters.
- Keep the terminal design system in `src/styles/global.css` and the documented UX (30-min TTL, 140 chars, rotating handles, commands, palette). This is a hardening pass, not a redesign.
- The live database already has `users` docs in the old shape (`handle`, `email`, `banned`, …) and messages with `uid`. New code and rules must not lock out existing users on their next login. Any data migration is written as a script plus instructions. **It is never run against production.**
- Node 20+ for the app. The Firestore emulator needs Java, which is available locally. CI must install it (`actions/setup-java`).

## Scope
**In:**
- **Schema and rules redesign for privacy** (fixes 1, 2, 5, 9). Target shape (the run may refine it and record the reason in Decisions):
  - `users/{uid}`: private. Only the owner and admins can read it. Holds `email`, `banned`, `createdAt`, `lastSeen`, `handle`, `lastPostAt`. The owner can't change `email`, `createdAt` or `banned`.
  - `messages/{id}`: holds `handle`, `text`, `timestamp`, `expiresAt`, `type: 'user'`, and **no uid or other stable user id**. The create rule checks the author with `get(/users/$(request.auth.uid)).data.handle == request.resource.data.handle`.
  - An admin-only mapping (for example `handles/{handle} → { uid, createdAt, expiresAt }`), written when a handle is created or rotated, so moderators can resolve a reported handle. Give it a TTL field so the mappings age out.
  - "Own message" detection in the client compares handles, not uids.
- **Server-side access** (fixes 3, 4): every read and write needs a verified UPNG email (`request.auth.token.email_verified == true` and the email matches `@([a-z0-9-]+\.)*upng\.ac\.pg$`, case-insensitive), and a non-banned user doc for writes.
- **Strict validation** (fixes 6, 7): exact key sets (`keys().hasOnly/hasAll`), `timestamp == request.time`, `expiresAt` in `(request.time, request.time + 35m]` for messages and `≤ request.time + 25h` for polls. Poll create has zeroed counters and empty voters. A vote changes exactly one of `yesVotes`/`noVotes` by +1 and appends exactly the caller's uid. Poll voters as raw uids would re-create the linking problem, so store a per-poll value that can't be linked across polls (for example a hash of uid+pollId computed by the client and checked in rules if possible). If rules can't check it, record the trade-off in Decisions and pick the most private option that rules can enforce.
- **Server-enforced rate limit** (fix 8) without Functions: a message create must be a batched write that also sets `users/{uid}.lastPostAt = request.time`, and the rule needs `lastPostAt + 2s < request.time` (use `getAfter`/`existsAfter`). Do the same for poll creation with a longer gap (for example 5 min).
- **Admins** (fix 10) on Spark: an `admins/{uid}` doc that is created by hand in the console and can't be written by clients. Rules give admins read on `users`, `reports`, `suggestions` and `handles`, update on `users.banned`, and update/delete on reports and suggestions (for example `status: open|resolved`).
- **Admin UI:** an `/admin` route that renders only for admins and stays in the terminal style. It lists open reports with the reported handle resolved to email and uid, lets an admin ban or unban and mark a report resolved, and lists suggestions. Lazy-load it so regular users don't download it.
- **Client updates** for all of the above: UserContext writes the handle mapping on rotation, sends use a batched write with `lastPostAt`, `/report` stores the reported handle (not a uid), polls use the new voter scheme, and there are clear error toasts when rules reject an action (banned, rate-limited, invalid).
- **Migration script** `scripts/migrate-2026-12.ts`, run with the Admin SDK by hand: strip `uid` from live messages (or just let TTL drain them, and document that), create `handles` mappings for current users, and leave old fields valid. It ships with a README section. The run tests it only against the emulator.
- **Tests:**
  - Vitest unit tests for `commandParser`, `identity`, handle generation and any new pure helpers.
  - `@firebase/rules-unit-testing` against the Firestore emulator for **every rule**. Each problem above (1–9) gets at least one allow test and one deny test.
  - A small component test (Testing Library) for the admin gate is enough for UI.
- **Lint and format:** ESLint (flat config, typescript-eslint, react-hooks) plus Prettier, or the existing style if one can be inferred. Fix what it finds, without behaviour changes.
- **CI:** a new workflow on pull requests and pushes that runs lint, typecheck, unit tests, rules tests (emulator with Java) and the build. The deploy workflow must depend on these checks passing. Replace the `echo` of the service-account secret with `google-github-actions/auth` or an equivalent that doesn't write the key through shell interpolation.
- **Dependency upgrades:** clear `npm audit` high and critical findings. Move to current stable Firebase JS SDK, Vite, `@vitejs/plugin-react` and `vite-plugin-pwa`. Try React 19 and React Router 7. If either needs more than modest changes or breaks something, stay on 18/6 latest and record why. Update `functions/` to firebase-functions v2 API, firebase-admin latest and Node 22. Adapt the flood check to the new schema (it stays optional and undeployed).
- **Docs:** update the README (schema, security rules summary, caveats, admin setup, scripts, testing), `docs/DEPLOYMENT.md` (rules deploy order, migration steps, admin bootstrap, TTL on `handles`) and add `firestore.indexes.json` if new queries need indexes.

**Out:**
- No Blaze-only features, and no deploying anything.
- No new chat features (rooms, DMs, images, reactions, notifications) and no visual redesign.
- No content filtering or AI moderation.
- No native Android app.
- No changes to the Firebase project settings, auth providers or authorized domains.

## Definition of done
- [ ] Problems 1–9 each have rules tests that prove the bad action is **denied** and the legitimate action is **allowed**. All pass: `npm run test:rules`.
- [ ] A signed-in non-admin can't read any doc that contains an email or uid, and no `messages` doc written by the new client contains a uid. A rules test covers the first part and a unit/integration test the second.
- [ ] A non-UPNG or unverified account can't read or write any collection (rules tests).
- [ ] An admin (a doc in `admins/`) can see reports with emails, ban and unban, and resolve reports. A non-admin gets nothing from `/admin`, including the lazy chunk's data reads (rules tests plus a component test).
- [ ] `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:rules` and `npm run build` all pass locally, with no lint warnings left suppressed without a comment.
- [ ] `npm audit --omit=dev` shows 0 high/critical. The dev audit is either 0 high/critical or each remaining one is explained in Decisions.
- [ ] `cd functions && npm run build` passes on the v2 API and Node 22.
- [ ] CI workflow file is valid (checked with `actionlint` if available) and the deploy job needs the test job.
- [ ] Manual smoke test on the emulator suite (`firebase emulators:start` plus `npm run dev` pointed at emulators with an env flag): sign in, send, poll and vote, report, rotate handle on re-login, admin bans the reporter's target, and the banned user can no longer post. Write the result in the TODO progress log.
- [ ] README and DEPLOYMENT.md describe the new schema, admin bootstrap, migration steps and the safe order of deploys.
- [ ] All work is on branch `claude/security-hardening-2026-12`, pushed, with no merge to `master`.

## How to verify
- Install: `npm ci && (cd functions && npm ci)`
- Lint, types, unit tests: `npm run lint && npm run typecheck && npm test`
- Rules tests: `npm run test:rules`, a script that wraps `firebase emulators:exec --only firestore,auth "vitest run --config vitest.rules.config.ts"` or similar
- Build: `npm run build && (cd functions && npm run build)`
- Manual: `firebase emulators:start --only auth,firestore` and `VITE_USE_EMULATORS=1 npm run dev`, then follow the smoke test above
- Audit: `npm audit --omit=dev`

## Assumptions
- "Staff" admins are added by hand in the Firebase console by creating `admins/{uid}`. No UI to grant admin.
- The Firestore emulator works offline once `firebase-tools` is installed as a dev dependency. Add it to devDependencies so the run doesn't rely on a global install.
- A short window where old clients (cached PWA) fail writes after the new rules deploy is acceptable. DEPLOYMENT.md documents deploying hosting first, then rules.
- Handles stay `Adjective_Animal_NN`. Collisions are possible. On a collision with a live mapping, the client regenerates, and a rules check blocks taking a handle that is already mapped to another uid.
