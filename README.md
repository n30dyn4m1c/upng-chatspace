# UPNG Chatspace

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Deploy to Firebase Hosting](https://github.com/n30dyn4m1c/upng-chatspace/actions/workflows/firebase-deploy.yml/badge.svg)](https://github.com/n30dyn4m1c/upng-chatspace/actions/workflows/firebase-deploy.yml)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%7C%20Firestore-FFCA28?logo=firebase&logoColor=black)

Anonymous, ephemeral live chat for the University of Papua New Guinea community — students and staff. Messages self-destruct after 30 minutes. Identity rotates on every login. Nothing a fellow user can read links a message to a person.

A terminal-styled PWA on Firebase: Google sign-in gated to verified `upng.ac.pg` addresses, handles generated per session, security rules that keep emails and uids out of every document a normal user can read, and Firestore native TTL policies that clear messages without any server code running or Blaze billing required.

**Live:** [upng-chatspace.web.app](https://upng-chatspace.web.app)

## Features

- **Restricted access** — Google sign-in with a verified `upng.ac.pg` email (including subdomains such as `student.upng.ac.pg` or `staff.upng.ac.pg`), enforced in the security rules for every read and write
- **No identities in chat data** — random handles (e.g. `Silent_Kapul_42`) assigned fresh on every new session/login; messages, polls, reports and suggestions store handles only, never an email or uid
- **Rate limits in the rules** — one message per 2 seconds and one poll per 5 minutes per account, enforced by Firestore rules (no Cloud Functions needed)
- **Admin console** — `/admin`, for accounts listed in `admins/{uid}`: open reports with the reported handle resolved to an account, ban/unban, resolve
- **Ephemeral** — messages vanish from every screen after 30 minutes; physical deletion via Firestore native TTL policy (free-plan friendly)
- **140-character limit** — enforced client-side and in Firestore security rules
- **Live polls** — tap to vote on the poll card, or use `/vote`; results stay hidden until you've answered so the tally can't anchor your choice
- **Reports and suggestions** — slash commands wired to Firestore
- **Command palette** — typing `/` opens an autocomplete over every command, so the feature set is discoverable without reading docs
- **Visible decay** — each message carries a life rail that drains over its 30 minutes, then dims and desaturates in its final minutes
- **Terminal UI** — monospace, phosphor-on-near-black, installable as a PWA
- **Resilient sign-in** — popup auth with automatic fallback to full-page redirect when pop-ups are blocked (mobile browsers, standalone PWA, in-app browsers)

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript 5.9, Vite 8 |
| Backend | Firebase 12 (Auth, Firestore, Hosting; Cloud Functions optional) |
| PWA | vite-plugin-pwa + Workbox |
| Routing | React Router 7 |
| Tests | Vitest + Testing Library; `@firebase/rules-unit-testing` on the emulator |
| CI/CD | GitHub Actions: lint, typecheck, tests, rules tests and build on every PR; deploy to Firebase Hosting on push to `master` only after those pass |

## Design System

The interface is a terminal, deliberately — but a designed one. Everything
lives in `src/styles/global.css`, which is organised as tokens first, then
components, and carries the reasoning inline.

**One idea drives the whole thing: decay is visible.** Each message has a life
rail in the gutter whose fill is the fraction of its 30 minutes remaining; it
drains continuously, then the row dims and desaturates in its last five
minutes and again in its last sixty seconds. The status rail counts down to
the next deletion. The product's central promise is something you watch
happen rather than something you read in a tagline.

**Colour is a small, meaningful set.** A cool near-black surface lifted in
three steps, lit by one phosphor green that means *live, yours, act on this*.
Plasma blue is the system talking, ember red is a warning, and solar amber
belongs to polls. Speaker colours are derived from the handle string
(`src/utils/identity.ts`) and restricted to the 120°–300° cool arc, so a
handle can never be confused with an alert — and because the colour and its
sigil are derived, not stored, they rotate automatically when the handle does.

**Type is one monospace family** across a clamped six-step scale, so the
layout holds from a 320px campus phone up to a projector without a single
width media query.

**Motion is two curves and no decoration that carries meaning.** Everything
animated is also expressed in colour, position or text, which is why
`prefers-reduced-motion` can switch all of it off with no loss of
information.

## Project Structure

```
upng-chatspace/
├── src/
│   ├── firebase.ts              # Firebase app init (auth + db exports; emulators with VITE_USE_EMULATORS=1)
│   ├── App.tsx                  # Router + auth guard
│   ├── main.tsx                 # React root
│   ├── context/
│   │   └── UserContext.tsx      # Auth state, profile, per-login handle rotation
│   ├── pages/
│   │   ├── Login.tsx            # Entry screen + Google OAuth (popup → redirect fallback)
│   │   ├── Terminal.tsx         # Chat orchestration: live data, clocks, actions
│   │   └── Admin.tsx            # Moderation console (lazy-loaded, admins only)
│   ├── components/
│   │   ├── Composer.tsx         # Message box, command palette, character meter
│   │   ├── MessageRow.tsx       # One message + its draining TTL rail
│   │   ├── PollCard.tsx         # Live poll with tap-to-vote
│   │   ├── StatusRail.tsx       # Signal count, presence, next-fade countdown
│   │   ├── IdentityReveal.tsx   # Handle reveal shown once per session
│   │   ├── Sigil.tsx            # Per-handle glyph + colour
│   │   ├── AdminGate.tsx        # Route guard for /admin
│   │   └── Toasts.tsx           # Transient feedback (kept out of the transcript)
│   ├── lib/
│   │   ├── writes.ts            # Every client write, in the shape the rules accept
│   │   └── admin.ts             # Admin console reads/writes
│   ├── utils/
│   │   ├── commandParser.ts     # Command specs + slash command parser
│   │   ├── handle.ts            # Handle word lists + generator (mirrored in the rules)
│   │   ├── payloads.ts          # Document builders (TTLs, rate-limit stamps)
│   │   ├── voterToken.ts        # Per-poll voter token (sha256 of uid/pollId)
│   │   └── identity.ts          # Deterministic hue/sigil derived from a handle
│   └── styles/
│       └── global.css           # Design system: tokens, components, motion
├── functions/
│   └── src/index.ts             # Optional: scheduled cleanup + flood detection (Blaze only)
├── firestore.rules              # Security rules (access, privacy, rate limits)
├── firestore.indexes.json       # Composite index for the optional flood check
├── scripts/migrate-2026-12.ts   # One-off data migration (Admin SDK, dry run by default)
├── tests/rules/                 # Security rules tests (emulator)
├── tests/unit/                  # Unit tests outside src/
├── vite.config.ts               # Build, PWA manifest, service worker config
└── .github/workflows/           # ci.yml (checks) + firebase-deploy.yml (checks, then deploy on master)
```

## Authentication Flow

1. `Login.tsx` calls `signInWithPopup` with the Google provider (`prompt: select_account`, so shared lab machines always get the account chooser).
2. If the environment can't do pop-ups (`auth/popup-blocked`, standalone PWA, in-app browser), it automatically falls back to `signInWithRedirect`; redirect errors are surfaced via `getRedirectResult` on the next load.
3. `UserContext` checks that the email is verified and on the `upng.ac.pg` domain (subdomains included), signs out banned accounts, and creates the profile in `users/{uid}` or rotates its handle. The security rules make the same checks, so skipping the client changes nothing.
4. Handle rotation is per browser session: a `sessionStorage` marker survives page refreshes but is cleared by **Exit** or closing the tab — so every real login gets a brand-new identity. Each new handle is claimed in the admin-only `handles/{handle}` collection in the same batch as the profile change, so a handle always belongs to one account and a moderator can resolve it.

### Why the service worker config matters

The PWA service worker must **never** intercept Firebase's reserved `/__/*` namespace. The sign-in popup navigates to `/__/auth/handler` on the hosting domain; without `navigateFallbackDenylist: [/^\/__\//]` in `vite.config.ts` the service worker serves the app shell there instead and authentication silently fails inside the popup. Keep that line intact when touching the workbox config.

### Sign-in troubleshooting checklist

| Symptom | Likely cause | Fix |
|---|---|---|
| Popup opens but shows the app's boot screen | Service worker hijacked `/__/auth/handler` | Keep `navigateFallbackDenylist` in `vite.config.ts`; users with a stale SW need a hard refresh (the SW auto-updates on next visit) |
| Popup never appears | Browser pop-up blocker | The app auto-falls back to redirect sign-in; or allow pop-ups |
| `auth/unauthorized-domain` | Domain missing from Firebase Console → Authentication → Settings → Authorized domains | Add `upng-chatspace.web.app`, `upng-chatspace.firebaseapp.com`, and any custom domain |
| "ACCESS DENIED: a upng.ac.pg email is required" | Signed in with a non-UPNG Google account | Use the account chooser to pick a UPNG account |
| `auth/operation-not-allowed` | Google provider disabled | Enable it in Console → Authentication → Sign-in method |

## Firestore Schema

Who can read each collection is the point of the design: everything a normal
user can read holds handles only.

**`users/{uid}`** — the owner and admins only
```
handle        string    — current handle, regenerated on every new session/login
email         string    — must equal the signed-in email at creation
createdAt     timestamp
lastSeen      timestamp
banned        boolean   — only admins can change it
lastPostAt    timestamp — rate-limit stamp, written with each message (optional)
lastPostId    string    — id of that message
lastPollAt    timestamp — rate-limit stamp, written with each poll (optional)
lastPollId    string    — id of that poll
```

**`handles/{handle}`** — admins only (clients may create/claim but never read)
```
uid           string    — the account holding this handle
createdAt     timestamp
expiresAt     timestamp — createdAt + 7 days (TTL field). An expired handle can be claimed again.
```

**`admins/{uid}`** — created by hand in the console; a user can check only their own

**`messages/{id}`** — any verified UPNG user
```
handle        string
text          string    — 1–140 chars
timestamp     timestamp — server time
expiresAt     timestamp — now + 30 min (TTL field)
type          'user'
```

**`polls/{id}`** — any verified UPNG user
```
question      string    — 1–140 chars
creatorHandle string
yesVotes      number
noVotes       number
voters        string[]  — per-poll voter tokens: hex sha256(uid + "/" + pollId)
createdAt     timestamp
expiresAt     timestamp — now + 24 h (TTL field)
```

**`reports/{id}`** — create by users, read/resolve by admins
```
targetHandle   string
reporterHandle string    — must be the reporter's current handle
status         'open' | 'resolved'
createdAt      timestamp
```

**`suggestions/{id}`** — create by users, read/resolve by admins: `text`, `submitterHandle`, `status`, `createdAt`.

Documents written before the 2026-12 update may still hold old fields (`uid`
on messages, raw uids in `voters`, `reporterUid` on reports). See
[Data migration](#data-migration-2026-12).

## Message Deletion (free-plan friendly)

Deletion is decoupled from visibility:

1. **Visibility** — clients query `expiresAt > now`, so a message vanishes from every screen the moment its 30 minutes are up. No server work required.
2. **Physical deletion** — Firestore **native TTL policies** hard-delete documents (typically within 24 h of expiry). TTL policies work on the free Spark plan and cost nothing. Set them on `messages.expiresAt`, `polls.expiresAt` and `handles.expiresAt` (see `docs/DEPLOYMENT.md`).

## Slash Commands

| Command | Description |
|---|---|
| `/help` | Show command reference |
| `/report @Handle` | Flag a user for admin review |
| `/poll "Question"` | Start a 24-hour flash poll |
| `/vote yes\|no` | Cast a vote on the active poll |
| `/suggest "Idea"` | Submit a feature suggestion |
| `/whoami` | Show your current session identity |

Typing `/` in the message box opens a command palette over the same list —
`↑`/`↓` to choose, `Tab` to insert, `Esc` to close. `COMMANDS` in
`src/utils/commandParser.ts` is the single source of truth for both the
palette and `/help`, so adding a command there surfaces it in both places.

Other keyboard shortcuts: `↑` on an empty box recalls your last message,
`Esc` clears the box.

## Local Development

**Prerequisites:** Node 22.12+, Java 21+ (for the Firebase emulators). The Firebase CLI is a dev dependency, so `npx firebase` works without a global install.

```bash
npm install
npm run dev          # http://localhost:5173 — talks to the LIVE project
```

To work against local emulators instead (recommended):

```bash
npm run emulators                      # auth + firestore emulators, UI on :4000
VITE_USE_EMULATORS=1 npm run dev       # in a second terminal
```

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck, then production build into `dist/` |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm run typecheck` | `tsc` for the app and for the Node-side files |
| `npm run format` / `format:check` | Prettier |
| `npm test` | Unit and component tests (Vitest, jsdom) |
| `npm run test:rules` | Security rules tests: starts the auth + firestore emulators, runs `tests/rules`, stops them |
| `npm run emulators` | Start the auth + firestore emulators for manual testing |
| `npm run migrate -- …` | The 2026-12 data migration (see below) |

### Testing

- `npm test` covers the command parser, handle generator, document builders,
  error mapping and the admin route guard.
- `npm run test:rules` runs the rules against the emulator (project id
  `demo-upng-chatspace`, which never touches a real project). Each security
  problem from the 2026-12 review has a test that shows the exploit is denied
  and a matching test that shows the honest action is allowed
  (`tests/rules/holes.test.ts` reproduces the old exploits). Other files cover
  access, privacy, rate limits, polls, moderation, the real client write
  helpers (`src/lib/writes.ts`) and the migration.
- CI runs lint, typecheck, both test suites and the build on every pull
  request; the deploy job runs only if they pass.

For Cloud Functions (optional, Blaze plan only):

```bash
cd functions
npm install
npm run build
npm run serve        # local emulator
```

## Build & Deploy

Pushes to `master` deploy automatically via GitHub Actions (`.github/workflows/firebase-deploy.yml`, requires the `FIREBASE_SERVICE_ACCOUNT` repo secret). Manual deploys:

```bash
npm run build                                  # tsc + vite build → dist/

# Free (Spark) plan — hosting + rules only:
firebase deploy --only hosting,firestore:rules

# Blaze plan — everything including functions:
firebase deploy
```

The build splits vendor code (`firebase`, `react`) into separate long-cached chunks, so routine deploys only invalidate the small app chunk — a meaningful saving on slow campus connections. See `docs/DEPLOYMENT.md` for the full deploy/verification checklist and `docs/ONBOARDING.md` for the user-outreach playbook.

## Cloud Functions (optional — Blaze plan only)

Scheduled functions require Cloud Scheduler (Blaze plan). On Spark, **skip deploying functions** — the TTL policy covers cleanup.

| Function | Trigger | Behaviour |
|---|---|---|
| `scheduledCleanup` | Every 60 minutes | Batch-deletes messages where `expiresAt < now` (redundant with TTL policy) |
| `onMessageCreate` | Firestore write | Resolves the author through `handles/{handle}`; bans the account and deletes the message if the handle sent > 100 messages in 10 minutes |

The functions use the v2 API on Node 22. The security rules already rate-limit
posting, so the flood check is a second line of defence, not a requirement.

## Security Rules Summary

Access, privacy and rate limits all live in `firestore.rules`, so they hold
on the Spark plan and against anyone calling Firestore directly with the
public web config.

- **Who gets in** — every read and write requires a signed-in account with a *verified* email on `upng.ac.pg` or a subdomain of it. Look-alike domains (`notupng.ac.pg`) and unverified addresses are denied.
- **Banned accounts** — can't post, vote, create polls, report or suggest; the client signs them out.
- **Users** — readable only by the owner and admins. On create the email must match the token and `banned` must be false. Owners can change only their handle, `lastSeen` and the rate-limit stamps; only admins can change `banned`.
- **Handles** — admin-only reads. A client can claim a handle only for itself, only if it's free or its mapping has expired, and only in the same batch that sets it on the profile. Handles must come from the generator's word lists.
- **Messages** — exact field set (no uid, no email), text 1–140 chars, server timestamp, `expiresAt` at most ~35 min out, and the handle must be the author's current, mapped handle. Each message must be written in a batch with a `lastPostAt` stamp, and the rules require 2 seconds since the previous one. No updates or deletes from clients.
- **Polls** — the same pattern for creation (one per 5 minutes per account). A vote adds exactly one to one counter and appends the caller's own voter token, once.
- **Reports / suggestions** — handles only, `status: 'open'` on create; only admins can read, resolve or delete them.
- **Admins** — listed in `admins/{uid}`, which no client can write. Admins can read users and handles, resolve reports and suggestions, and set `banned`.

## Admin setup

1. The future admin signs in once with their UPNG account, so `users/{uid}`
   exists. Find their uid in Console → Authentication → Users.
2. Console → Firestore → Data → *Start collection* `admins` → document id =
   that uid → add any field (for example `note: "moderator"`). Delete the doc
   to remove the admin.
3. They reload the app: an **Admin** link appears in the terminal header and
   `/admin` opens the console. Non-admins who open `/admin` are sent back to
   the terminal, and the console code is never downloaded for them.

In the console an admin sees each open report with the reported handle
resolved to its account (email and uid), and can **Ban**/**Unban** that
account and **Resolve** the report. Suggestions can be resolved too. The
resolution works while the handle's mapping is live (7 days); after that the
report shows the handle as unresolvable.

## Data migration (2026-12)

`scripts/migrate-2026-12.ts` brings data written by the old client into the
new shape. It uses the Admin SDK, is a **dry run unless you pass `--apply`**,
and is safe to run more than once.

- Creates `handles/{handle}` for each user's current handle (collisions and
  invalid handles are listed; those users get a fresh handle at next login).
- Removes `creatorUid` from polls and converts raw uids in `voters` to voter
  tokens, so earlier voters still can't vote twice.
- Adds `status` to old reports and suggestions so they show in the console.
- Counts messages that still carry `uid`. They are hidden 30 minutes after
  posting and the TTL policy deletes them within about 24 hours; pass
  `--strip-message-uids` to remove the field right away.
- Missing `lastPostAt`/`lastPollAt` need no backfill: the rules treat them as
  "never posted". Other old fields are left in place.

```bash
# Try it on the emulator first
npm run emulators
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run migrate -- --project upng-chatspace
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run migrate -- --project upng-chatspace --apply
```

Running it against the live project is a manual step for the project owner,
described in `docs/DEPLOYMENT.md`. Writing to a live project needs
`--confirm-live` as well as `--apply`. The script is tested in
`tests/rules/migration.test.ts`.

## PWA

Installable as a standalone PWA. Workbox precaches static assets and applies a `NetworkFirst` strategy (10 s timeout) to Firestore API calls for basic offline resilience. Firebase's reserved `/__/*` paths are excluded from the SPA navigation fallback so authentication always reaches the network.

## Caveats

- **What is guaranteed, and what isn't.** No document a normal user can read contains an email or uid: messages, polls, reports and suggestions hold handles only, and voters are stored as per-poll tokens that can't be linked across polls. But this is not legal anonymity. Each profile still stores the email, and for 7 days `handles/{handle}` links a handle to its account so moderators can act on reports. Admins and anyone with access to the Firebase project can see who posted under a handle in that window, and the operator can be compelled to disclose it.
- **Deletion has a delay.** Messages disappear from every screen the instant `expiresAt` passes, but the underlying document isn't physically removed until the Firestore TTL sweep runs, which can take up to 24 hours.
- **Moderation is manual.** `/report`, the admin console and the rules' rate limits are the tools; there's no automated content filtering beyond the 140-character cap. The optional flood auto-ban needs Cloud Functions (Blaze).
- **Handles can be squatted.** Handles come from a fixed word list (18 × 12 × 90 ≈ 19,000). A user could claim many free handles to block them; this is accepted for now, since claims are tied to the account and the client simply draws again.
- **Bundle note.** Firestore 12 bundles `re2js` for a pipeline feature this app doesn't use. `vite.config.ts` aliases it to a stub (`src/stubs/re2js.ts`) to save ~46 KB gzipped.
- **Cloud Functions are optional and Blaze-only.** On the free Spark plan, skip deploying `functions/` — the TTL policy alone covers cleanup, and `onMessageCreate` flood detection simply won't run.

## Author

Built by [Neo Malesa](https://github.com/n30dyn4m1c).
