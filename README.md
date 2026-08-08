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
- **Live polls, reports, suggestions** — slash commands wired to Firestore
- **Terminal UI** — retro green-on-black aesthetic, installable as a PWA
- **Resilient sign-in** — popup auth with automatic fallback to full-page redirect when pop-ups are blocked (mobile browsers, standalone PWA, in-app browsers)

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite 5 |
| Backend | Firebase (Auth, Firestore, Cloud Functions, Hosting) |
| PWA | vite-plugin-pwa + Workbox |
| Routing | React Router v6 |
| CI/CD | GitHub Actions → Firebase Hosting on push to `master` |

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
│   │   ├── Login.tsx            # Boot sequence + Google OAuth (popup → redirect fallback)
│   │   └── Terminal.tsx         # Main chat interface
│   ├── utils/
│   │   └── commandParser.ts     # Slash command parser
│   └── styles/
│       └── global.css           # Terminal theme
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
4. Handle rotation is per browser session: a `sessionStorage` marker survives page refreshes but is cleared by `[EXIT]` or closing the tab — so every real login gets a brand-new identity.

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
