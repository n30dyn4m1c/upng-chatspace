# UPNG Chatspace

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Deploy to Firebase Hosting](https://github.com/n30dyn4m1c/upng-chatspace/actions/workflows/firebase-deploy.yml/badge.svg)](https://github.com/n30dyn4m1c/upng-chatspace/actions/workflows/firebase-deploy.yml)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%7C%20Firestore-FFCA28?logo=firebase&logoColor=black)

Anonymous, ephemeral live chat for the University of Papua New Guinea community — students and staff. Messages self-destruct after 30 minutes. Identity rotates on every login. Nothing is archived, nothing is attributable.

A terminal-styled PWA on Firebase: Google sign-in gated to `upng.ac.pg` addresses, pseudonymous handles generated per session, and a Firestore native TTL policy that clears messages without any server code running or Blaze billing required.

**Live:** [upng-chatspace.web.app](https://upng-chatspace.web.app)

## Features

- **Restricted access** — Google sign-in with any `upng.ac.pg` email (including subdomains such as `student.upng.ac.pg` or `staff.upng.ac.pg`)
- **Pseudonymous** — random handles (e.g. `Silent_Kapul_42`) assigned fresh on every new session/login; email is never shown in chat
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
| Frontend | React 18, TypeScript, Vite 5 |
| Backend | Firebase (Auth, Firestore, Cloud Functions, Hosting) |
| PWA | vite-plugin-pwa + Workbox |
| Routing | React Router v6 |
| CI/CD | GitHub Actions → Firebase Hosting on push to `master` |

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
│   ├── firebase.ts              # Firebase app init (auth + db exports)
│   ├── App.tsx                  # Router + auth guard
│   ├── main.tsx                 # React root
│   ├── context/
│   │   └── UserContext.tsx      # Auth state, profile, per-login handle rotation
│   ├── pages/
│   │   ├── Login.tsx            # Entry screen + Google OAuth (popup → redirect fallback)
│   │   └── Terminal.tsx         # Chat orchestration: live data, clocks, actions
│   ├── components/
│   │   ├── Composer.tsx         # Message box, command palette, character meter
│   │   ├── MessageRow.tsx       # One message + its draining TTL rail
│   │   ├── PollCard.tsx         # Live poll with tap-to-vote
│   │   ├── StatusRail.tsx       # Signal count, presence, next-fade countdown
│   │   ├── IdentityReveal.tsx   # Handle reveal shown once per session
│   │   ├── Sigil.tsx            # Per-handle glyph + colour
│   │   └── Toasts.tsx           # Transient feedback (kept out of the transcript)
│   ├── utils/
│   │   ├── commandParser.ts     # Command specs + slash command parser
│   │   └── identity.ts          # Deterministic hue/sigil derived from a handle
│   └── styles/
│       └── global.css           # Design system: tokens, components, motion
├── functions/
│   └── src/index.ts             # Optional: scheduled cleanup + flood detection (Blaze only)
├── firestore.rules              # Security rules
├── vite.config.ts               # Build, PWA manifest, service worker config
└── .github/workflows/           # Auto-deploy on push to master
```

## Authentication Flow

1. `Login.tsx` calls `signInWithPopup` with the Google provider (`prompt: select_account`, so shared lab machines always get the account chooser).
2. If the environment can't do pop-ups (`auth/popup-blocked`, standalone PWA, in-app browser), it automatically falls back to `signInWithRedirect`; redirect errors are surfaced via `getRedirectResult` on the next load.
3. `UserContext` validates the email against the `upng.ac.pg` domain pattern (subdomains included), rejects banned accounts, and creates/rotates the pseudonymous profile in `users/{uid}`.
4. Handle rotation is per browser session: a `sessionStorage` marker survives page refreshes but is cleared by **Exit** or closing the tab — so every real login gets a brand-new identity.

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

**`users/{uid}`**
```
handle        string    — pseudonym, regenerated on every new session/login
email         string
createdAt     timestamp
lastSeen      timestamp
banned        boolean
```

**`messages/{id}`**
```
uid           string
handle        string
text          string    — max 140 chars
timestamp     timestamp
expiresAt     timestamp — now + 30 min (also the Firestore TTL field)
type          'user' | 'system'
reported      boolean
```

**`polls/{id}`** — question, creator, `yesVotes`/`noVotes` counters, `voters[]`, 24 h `expiresAt`
**`reports/{id}`**, **`suggestions/{id}`** — write-only from clients; admin/Functions read

## Message Deletion (free-plan friendly)

Deletion is decoupled from visibility:

1. **Visibility** — clients query `expiresAt > now`, so a message vanishes from every screen the moment its 30 minutes are up. No server work required.
2. **Physical deletion** — a Firestore **native TTL policy** on `messages.expiresAt` hard-deletes documents (typically within 24 h of expiry). TTL policies work on the free Spark plan and cost nothing. Enable via Console → Firestore → *Time-to-live*, collection group `messages`, field `expiresAt`.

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

**Prerequisites:** Node 18+, Firebase CLI (`npm i -g firebase-tools`)

```bash
npm install
npm run dev          # http://localhost:5173
```

> The dev server connects to the live Firebase project by default. `localhost` is pre-authorized for Firebase Auth, so popup sign-in works out of the box. Use `firebase emulators:start` for an isolated environment.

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
| `onMessageCreate` | Firestore write | Auto-bans user and deletes message if > 100 messages in 10 minutes |

## Security Rules Summary

- **Users** — authenticated reads; users manage only their own document and can never change their own `banned` flag
- **Messages** — authenticated reads; creates validated on `uid`, text length 1–140, `expiresAt` capped at ~35 min; client deletes blocked (TTL/Functions only)
- **Polls** — votes may only increment counters and append the caller's own uid to `voters`, exactly once
- **Reports / suggestions** — client write-only; reads reserved for admin tooling
- **Domain whitelist** — any `upng.ac.pg` address (students + staff) enforced in `UserContext` before any profile is created

## PWA

Installable as a standalone PWA. Workbox precaches static assets and applies a `NetworkFirst` strategy (10 s timeout) to Firestore API calls for basic offline resilience. Firebase's reserved `/__/*` paths are excluded from the SPA navigation fallback so authentication always reaches the network.

## Caveats

- **Anonymity is pseudonymous, not legal anonymity.** Handles rotate per session and are never shown alongside an email, but the `uid` and email are still stored in Firestore against every message and profile document — this deters casual snooping, not a subpoena.
- **Deletion has a delay.** Messages disappear from every screen the instant `expiresAt` passes, but the underlying document isn't physically removed until the Firestore TTL sweep runs, which can take up to 24 hours.
- **Moderation is manual.** `/report` and rate-limited auto-bans (Cloud Functions, Blaze plan only) catch abuse; there's no automated content filtering beyond the 140-character cap.
- **Cloud Functions are optional and Blaze-only.** On the free Spark plan, skip deploying `functions/` — the TTL policy alone covers cleanup, and `onMessageCreate` flood detection simply won't run.

## Author

Built by [Neo Malesa](https://github.com/n30dyn4m1c).
