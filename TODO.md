# TODO: UPNG Chatspace — security, quality and moderation update

_Claude Code keeps this file updated. Read it first in every session._

## Status
**Current milestone:** done (M0–M8). Awaiting your review and a manual deploy
**Last updated:** 2026-12-20
**Branch:** `claude/security-hardening-2026-12`
**Blockers / questions for the user:** none blocking. Deploying, TTL policies, admin bootstrap and the live migration are yours to run (see docs/DEPLOYMENT.md); nothing was run against the real project

## Milestones

### M0: Baseline and tooling
- [x] Create branch `claude/security-hardening-2026-12` from `master`
- [x] Record baseline: `npm ci`, `npm run build`, `npm audit --omit=dev` counts → progress log
- [x] Add `firebase-tools` as a devDependency. Add `firestore.indexes.json` if missing and reference it in `firebase.json`
- [x] Add emulator config to `firebase.json` (auth, firestore, ui). Add `VITE_USE_EMULATORS` handling in `src/firebase.ts` (connect only when the flag is set)
- [x] Add scripts: `typecheck`, `lint`, `test`, `test:rules`
- [x] Verify: `firebase emulators:exec --only firestore "echo ok"` runs locally

### M1: Lint and unit tests on the current code
- [x] ESLint flat config (typescript-eslint, react-hooks, react-refresh) plus Prettier. Fix findings without changing behaviour
- [x] Vitest + jsdom. Unit tests for `commandParser` (every command, bad input, quoting), `identity` (deterministic hue/sigil, hue in 120–300°), handle generation format
- [x] Verify: `npm run lint && npm run typecheck && npm test`

### M2: Rules tests that reproduce the current holes
- [x] Set up `@firebase/rules-unit-testing` with helpers for: UPNG verified user, non-UPNG user, unverified user, banned user, admin
- [x] Write a failing (deny-expected) test for each problem 1–9 in SPECS.md, plus allow tests for the normal flows. Mark them `.fails` or skip-with-reason only until M3 makes them pass, and note which ones in the log
- [x] Verify: the suite runs, and the expected failures are exactly problems 1–9

### M3: New schema and rules
- [x] Rewrite `firestore.rules`: helper functions (`isUpng()`, `isAdmin()`, `notBanned()`, `userDoc()`), private `users`, `handles` (admin read, owner create/rotate with a collision guard), `admins` (no client writes), uid-free `messages` with handle check plus a `lastPostAt` batch rate limit, strict polls with per-poll voter tokens, reports/suggestions with status and admin access
- [x] Old-shape `users` docs stay readable and updatable by their owners (no lockout)
- [x] All M2 tests pass with no `.fails` or skip markers left. Add tests for: rate limit, handle collision, admin powers, field whitelists, expiry bounds
- [x] Verify: `npm run test:rules`

### M4: Client changes for the new schema
- [x] UserContext: create and rotate the handle with the `handles` mapping (batched), retry on collision, read the ban state from its own doc
- [x] Terminal: batched send with `lastPostAt`, no uid on messages, own-message detection by handle, `/report` by handle, poll create and vote with the new voter token, friendly toasts for permission-denied, rate-limit and banned cases
- [x] Unit test the payload builders, for example that a message payload has no `uid`
- [x] Verify: lint, typecheck, test, build. Then a manual run on the emulators: sign in, send, poll, vote, report, re-login rotates the handle

### M5: Admin view
- [x] Add an `admins/{uid}` check in UserContext (`isAdmin`)
- [x] Lazy-load the `/admin` route in terminal style: open reports (reported handle → email/uid via `handles` + `users`), ban/unban, resolve, suggestions list. Non-admins are redirected
- [x] Component test for the admin gate. Rules tests already cover data access
- [x] Verify: manual run on the emulators: admin bans a user, and the banned user's next send is denied and shows the toast

### M6: Dependency upgrades
- [x] Clear `npm audit` high/critical findings
- [x] Upgrade Firebase JS SDK, Vite, plugin-react and vite-plugin-pwa to current stable. Check that the PWA build still excludes `/__/` and the chunks still split
- [x] Try React 19 and React Router 7. Keep them or revert (record the reason in Decisions)
- [x] `functions/`: firebase-functions v2, firebase-admin latest, Node 22. Adapt the flood check to the `handles`/`lastPostAt` schema. Keep it undeployed
- [x] Verify: the full check suite, `cd functions && npm run build`, and bundle size compared with the M0 baseline (log it)

### M7: CI
- [x] `.github/workflows/ci.yml` on PR and push: setup-node 20, setup-java 21, `npm ci`, lint, typecheck, test, test:rules, build, functions build
- [x] Deploy workflow: make it depend on CI (a reusable workflow or `needs`), and switch to `google-github-actions/auth` with the existing `FIREBASE_SERVICE_ACCOUNT` secret
- [x] Verify: `actionlint` if available, and push the branch so CI runs on GitHub. Report the result

### M8: Migration and docs
- [x] `scripts/migrate-2026-12.ts` (Admin SDK, dry-run by default, `--apply` flag): backfill `handles` for existing users, report the count of messages still carrying `uid` (TTL drains them within about 24 h), set up `lastPostAt`. Test it against the emulator with seeded old-shape data
- [x] README: schema, security summary, caveats (update "pseudonymous" to say what is now guaranteed), admin setup, testing, scripts
- [x] DEPLOYMENT.md: safe order (hosting → wait → rules), TTL policy on `handles.expiresAt`, admin bootstrap, migration run steps, rollback (redeploy the previous rules)
- [x] Verify: every box in the SPECS.md Definition of done is ticked. Write the final summary in the log

## Progress log
<!-- Append one short entry per work block: what was done, what was verified, what's next. Newest at the bottom. -->
- 2026-12-20: Files created from a review of commit 9ea3f1f. Build passes, 0 tests, 17 audit findings (2 critical, 3 high).
- 2026-12-20 M0: Baseline on master: `npm ci` ok, `npm run build` ok. Bundle (gzip): firebase 106.16 KB, react 52.25 KB, app 10.40 KB, css 5.39 KB → JS total 168.8 KB (precache 647.9 KiB). `npm audit`: 17 (2 critical, 3 high, 12 moderate).
- 2026-12-20 M0: Upgraded Firebase 10→12, Vite 5→8, plugin-react 4→6, vite-plugin-pwa 0.20→2.0 early (see Decisions). Ported `manualChunks` to rolldown `codeSplitting.groups`; firebase/react chunks still split, `/__/` denylist still in `sw.js`. Added firebase-tools 15.40, emulator config, `firestore.indexes.json`, `VITE_USE_EMULATORS`, scripts, vitest configs. Verified `firebase emulators:exec --only firestore "echo ok"` and `npm run typecheck`.
- 2026-12-20 M1: ESLint 10 flat config (typescript-eslint, react-hooks 7, react-refresh) + Prettier (matches the existing no-semicolon style). Fixed 5 errors without behaviour change: set-state-in-effect in Composer/Login (state adjusted during render / lazy init), impure `Date.now()` in render, `any` in `CommandResult` (now a typed union), unused arg in functions. Two react-refresh warnings suppressed with a comment (hooks beside their providers). Extracted `generateHandle` to `src/utils/handle.ts`. 33 unit tests (commandParser, identity, handle). Verified lint, typecheck, test, build.
- 2026-12-20 M2: 151 rules tests in `tests/rules/` (helpers for UPNG/outsider/unverified/look-alike/anon, banned user, admin, old-shape profile). `holes.test.ts` reproduces each review problem P1–P9 exactly as an exploit against the old rules: all 12 exploits succeed today (run as `.fails`). Against the old rules: 95 pass, 56 expected failures listed in `tests/rules/pending.ts`. Expected-failure deny tests: P1×4, P2×2, P3×6, P4×1, P5×2, P6×3, P7×5, P8×2, P9×6, plus 2 for new requirements (reports must not carry `reporterUid`; a profile needs its handle mapping). The remaining 26 expected failures are allow tests for the new schema (uid-free messages, batched rate-limit stamp, handle mappings, voter tokens, admin access). Many new-schema deny tests already pass on the old rules only by accident, which is why `holes.test.ts` exists.
- 2026-12-20 M3: Rewrote `firestore.rules` (helpers `isUpng`, `isAdmin`, `notBanned`, `userDoc`, `holdsHandle`, `stampedAfter`). Deleted `tests/rules/pending.ts`; no `.fails`/skip left. Added tests: privacy sweep (all collections as a non-admin, after real client flows), handle-mapping expiry bounds, old-shape profile must rotate before posting, message expiry a year out, and `tests/unit/rules-sync.test.ts` (rules handle regex == generator word lists). Verified `npm run test:rules`: 8 files, 157 passed. Mutation check: making `users` readable by all fails both the P1 exploit test and the privacy sweep.
- 2026-12-20 M4: Client on the new schema. `src/utils/payloads.ts` (pure builders), `src/lib/writes.ts` (batched writes), `claimFreshHandle` (retry on collision, never re-draws the current handle), `writeErrors` (permission-denied → re-read own profile → banned: sign out with message; else rate-limit/invalid toast). Session key bumped to `chatspace-session-v2`. Own messages by handle. Client cooldown 2.5 s. Tests: 53 unit (payloads have no uid, handle retry, parser payloads carry only typed input) + `tests/rules/client-writes.test.ts` (the real write functions under the real rules: 162 rules tests pass). Lint, typecheck, build pass.
- 2026-12-20 M4 manual smoke (emulators + `VITE_USE_EMULATORS=1 npm run dev`, driven by Playwright): sign-in as two UPNG users ✓, send → other user receives, own message marked "you" ✓, stored message fields = `expiresAt,handle,text,timestamp,type` ✓, `/poll` → card on both ✓, tap Yes / `/vote no` ✓, double vote → "You already voted" ✓, voters are 64-hex tokens ✓, `/report @handle` → report stores handles only ✓, Exit + re-login rotates the handle and the new handle can post ✓, gmail.com account → "Access denied" ✓, no uid/email in any message or poll ✓. Caveat: the Google sign-in popup loads `apis.google.com`, which this sandbox's network blocks, so the script signs in with `signInWithCredential` plus an emulator Google credential on the app's own `auth` instance. Everything after the popup is the real app flow.
- 2026-12-20 M5: `isAdmin` read in parallel with the profile at login. `AdminGate` redirects before the lazy `Admin` chunk renders. `/admin` lists open reports (handle → `handles` → `users`: email, uid, banned, "mapping expired"), Ban/Unban, Resolve, and suggestions; data is fetched on demand (Refresh), not streamed, to save Spark reads. The admin chunk (1.8 KB gz) is excluded from the PWA precache so regular users never download it. "Admin" link in the topbar for admins only. Tests: AdminGate component test (signed-out → /login, non-admin → /terminal, chunk loader never called; admin → console) and `tests/rules/admin-console.test.ts` (the console's real data calls: allowed for admin, all refused for a non-admin). 56 unit, 164 rules tests pass.
- 2026-12-20 M5 manual smoke (emulators + dev server, Playwright): bob reports alice's handle ✓; bob → /admin lands on /terminal, 0 requests for the admin chunk, no Admin link ✓; staff user made admin by creating `admins/{uid}` by hand ✓; admin sees the report resolved to alice's email + uid ✓; Ban ✓; alice's next send is refused, she's signed out with "Access denied — this account has been suspended." and the message isn't stored ✓; alice can't sign back in ✓; Unban + Resolve → open reports empty, status `resolved` ✓. Fixed two layout nits found in the screenshots (console anchored to the bottom like the chat feed; underlined router links).
- 2026-12-20 M6: `npm audit --omit=dev`: 0 vulnerabilities. Full `npm audit`: 0 critical, 0 high, 15 moderate (all in dev tooling: firebase-tools, vite-plugin-pwa/workbox build chain). React Router 6 → 7.18 (needed for the audit), React 19 tried and reverted (see Decisions). functions: firebase-functions 7.4 (v2 API: `onSchedule`, `onDocumentCreated`), firebase-admin 14.7, Node 22, TS `nodenext`; flood check resolves the author via `handles/{handle}`; composite index (handle, timestamp) added. functions audit: 1 moderate. Full suite passed: lint, typecheck, test (56), test:rules (164), build, functions build. Both smoke scripts (M4 + M5) re-run on the upgraded stack: all steps pass. The production bundle built with the emulator flag loads with no console errors.
- 2026-12-20 M7: `ci.yml` (PR + push except master + `workflow_call`): Node 22, Java 21, cached emulator jars, `npm ci`, lint, typecheck, test, test:rules, build; separate functions job. `firebase-deploy.yml`: `checks` (uses ci.yml) → `deploy` (needs checks; `google-github-actions/auth@v2` with `FIREBASE_SERVICE_ACCOUNT`; `firebase deploy --only hosting,firestore:rules`). actionlint 1.7.12: 0 issues. First GitHub run failed on Node 20 (Vitest 5 needs ≥ 22.12) → moved to Node 22; run 50636612543 on c7271be: success (both jobs).
- 2026-12-20 M8: `scripts/migrate-2026-12.ts` (`npm run migrate`): dry run by default, `--apply`, `--confirm-live` for a live project, `--strip-message-uids`. `tests/rules/migration.test.ts` (5 tests) seeds old-shape data in the emulator: dry run changes nothing; before the migration an old user can't post; after `--apply` mapped users post, the collision loser can't, the earlier voter still can't vote again (token matches the client's), reports/suggestions get `status`, messages lose `uid`; a second run changes nothing. CLI dry run checked against the emulator only. README (schema, rules summary, admin setup, scripts, testing, migration, caveats) and DEPLOYMENT.md (rehearsal, safe order, TTL on messages/polls/handles, live migration, admin bootstrap, rollback) rewritten. Nothing was run against the real project.
- 2026-12-20 M6 bundle (gzip): baseline JS 168.8 KB (firebase 106.16 + react 52.25 + app 10.40) → now 187.0 KB (firebase 116.75 + react 58.41 + app 11.45 + runtime 0.35), +18.2 KB (+10.8%). The admin chunk (1.77 KB) is lazy and not precached. Breakdown of the growth: Firebase 10 → 12 +10.6, React Router 7 +6.2, new client code (writes, handle claiming, voter token) +1.0. Without the `re2js` stub, Firebase 12 would have been 163.2 KB (+57). PWA precache 647.9 → 618.2 KiB.

- 2026-12-20 Final: every box in the SPECS.md Definition of done ticked. Full run on c7271be + M8: lint 0 warnings, typecheck ok, `npm test` 56 passed (8 files), `npm run test:rules` 169 passed (11 files), `npm run build` ok, functions build ok (v2, Node 22), prettier clean. `npm audit --omit=dev`: 0. Full audit: 0 high/critical, 15 moderate (dev tooling). Bundle JS gzip 168.8 → 187.0 KB (+18.2 KB); admin chunk 1.77 KB lazy, not precached; precache 647.9 → 618.2 KiB. Smoke tests: M4/M5 logged above, re-run in M6. Nothing deployed, no migration run against the real project, no merge to master.

## Decisions
<!-- Non-obvious choices made during the run, each with a one-line reason. -->
- Spark plan only: everything is enforced in rules, and functions stay optional and undeployed (user's choice, no billing).
- Branch plus push, no merge to `master`: pushing to `master` auto-deploys the live site.
- Pulled the Firebase SDK / Vite / plugin-react / vite-plugin-pwa upgrades forward from M6 to M0: current Vitest (5.x) needs Vite ≥ 6.4 and current `@firebase/rules-unit-testing` needs a current Firebase SDK. Doing it once avoids writing the test configs twice.
- Firebase JS SDK 12, not 13: v13 declares Node ≥ 24.12 (CI and the spec use Node 20/22) and its bundle is larger again. `@firebase/rules-unit-testing` 5 matches SDK 12.
- firebase-tools pinned to 15.40: v16 refuses to run the emulators on Java < 25, and the spec and CI use Java 21.
- TypeScript stays on 5.9: typescript-eslint 8 supports TypeScript < 6.1 only.
- Rate-limit stamp has an id as well as a time: a message create needs `users.lastPostAt == request.time` **and** `users.lastPostId == <this message id>` after the batch. With the time alone, one batch could create hundreds of messages under a single stamp. Polls use `lastPollAt`/`lastPollId` with a 5-min gap.
- Poll voter token = hex SHA-256 of `uid + "/" + pollId`, recomputed in rules with `hashing.sha256`, so a client can only add its own token. Tokens differ per poll, so votes can't be linked across polls without knowing the uid, and uids are no longer in any doc a normal user can read. Admins (who can see uids) could link votes; this is accepted.
- `handles/{handle}` = `{uid, createdAt, expiresAt}`, admin-read only. `expiresAt` is 7 days ahead (rules accept 1–8 days), long enough for moderators to act on a report. Another user can take a handle once its mapping has expired. Posting needs both `users.handle == handle` and `handles/{handle}.uid == caller`, so two people can never post under one live handle.
- Handles must come from the generator's word lists (checked in rules), so nobody can pick names like `System_Notice_00` or `Admin_…`.
- Old-shape profiles (no mapping) can still log in and update `lastSeen`/`handle`, but can't post until their handle is mapped. The new client stores its session marker under a new key, so the first load after the update always rotates the handle, which writes the mapping. The migration script also backfills mappings.
- No TTL in `firestore.indexes.json`: TTL policies are set once in the console or with gcloud (DEPLOYMENT.md), and the deploy workflow keeps deploying only hosting and rules. This avoids an index deploy that could prompt to delete console-made indexes.
- Accepted risk: a scripted UPNG account could rotate handles quickly to hold many of the 19,440 possible handles for up to 8 days. Each mapping records its uid, so an admin can ban the account and delete its mappings. A rotation cooldown would also block a user who exits and logs straight back in to get a new identity.
- Client send cooldown is 2.5 s (was 2 s). The server needs more than 2 s between commits, and the client measures from the click, so the extra 0.5 s absorbs network jitter. Rejected sends still get a clear "Too fast" toast.
- React stays on 18.3: React 19 worked with no code changes, but it adds 23 KB gzipped to the react chunk (52 → 75 KB) and nothing in the app uses React 19 features. For low-bandwidth campus phones that isn't worth it. Revisit when a feature needs it.
- React Router 7 (7.18) is kept on React 18: every 6.x release has high-severity advisories with no 6.x fix. It costs 6 KB gzipped. Imports still use `react-router-dom`, which v7 keeps as a re-export, so no code changed. (Router 8 exists but needs React 19.)
- `overrides`: `@grpc/grpc-js` ^1.14.7 under `@firebase/firestore` (Firestore 12 pins ~1.9, which has high advisories; grpc is only used on Node, never in the browser bundle; the rules tests run exactly that Node path), and `tar` ^8.1.10 under `firebase-tools` (all of tar 7.x is affected; firebase-tools 16 uses tar 8 the same way, and the emulator suites run fine with it). Drop both overrides when moving to Firebase 13 / firebase-tools 16 (Node 24 / Java 25).
- `re2js` aliased to a throwing stub in Vite builds (`src/stubs/re2js.ts`): Firestore 12 bundles it only for Pipelines regex expressions (`like`, `regexContains`, `regexMatch`), calls it inside try/catch, and this app never uses Pipelines. This saves 46 KB gzipped. Tests run in Node with the real package. Remove the alias if the app ever uses Pipelines.
- Rules tests use the project id `demo-upng-chatspace`. The `demo-` prefix makes the emulators refuse to reach any real Google service.
- CI uses Node 22, not the Node 20 the M7 task named: Vitest 5 and jsdom 31 need Node ≥ 22.12 (the first CI run on Node 20 failed at worker start-up), and Node 20 is end-of-life. `engines` says `>=22.12`. Java stays 21.
- The deploy workflow calls `ci.yml` as a reusable workflow (`workflow_call`) and `deploy` `needs` it, so a red check blocks the deploy. `ci.yml` itself doesn't run on pushes to `master`, so checks aren't run twice there.
- Deploy order: hosting, then rules **straight after** (not "hosting → wait → rules"). The new client can't send against the old rules (they demand `uid` on messages), and the old client can't send against the new ones, so any wait between the two only stretches the broken window. The CI deploy does both in one command, which is also fine. Documented in DEPLOYMENT.md.
- Migration script: `firebase-admin` added as a **dev** dependency (the Admin SDK the spec names for the script; nothing ships to the browser). Runs with Node 22's `--experimental-strip-types`, so no ts-node/tsx dependency. Writing to a live project needs `--apply` **and** `--confirm-live`. Beyond the TODO list it also converts raw-uid poll voters to tokens and drops `creatorUid` (otherwise uids stay readable in live polls for up to 24 h and earlier voters could vote again) and adds `status` to old reports/suggestions (otherwise the admin console's `status == 'open'` query can't see them). `lastPostAt` needs no backfill: the rules treat a missing stamp as "never posted". Old admin-only fields (`reporterUid`, `submitterUid`, `resolved`) are left in place. Stripping `uid` from live messages is opt-in (`--strip-message-uids`); by default TTL drains them.
