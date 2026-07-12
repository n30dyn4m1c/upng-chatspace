# UPNG Chatspace

Anonymous, ephemeral live chat for the University of Papua New Guinea community — students and staff. Messages self-destruct after 30 minutes. Identity rotates on every login.

## Overview

- **Restricted access** — Google sign-in with any `upng.ac.pg` email (including subdomains such as `student.upng.ac.pg`) required
- **Pseudonymous** — random handles (e.g. `Silent_Kapul_42`) assigned fresh on every new session/login; email is never shown in chat
- **Ephemeral** — messages disappear from the feed after 30 minutes; physical deletion via Firestore native TTL policy (free-plan friendly)
- **140-character limit** — enforced client-side and in Firestore security rules
- **Terminal UI** — retro green-on-black aesthetic, PWA-installable

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite 5 |
| Backend | Firebase (Auth, Firestore, Cloud Functions, Hosting) |
| PWA | vite-plugin-pwa + Workbox |
| Routing | React Router v6 |

## Project Structure

```
upng-web-chat/
├── src/
│   ├── firebase.ts              # Firebase app init (auth + db exports)
│   ├── App.tsx                  # Router + auth guard
│   ├── main.tsx                 # React root
│   ├── context/
│   │   └── UserContext.tsx      # Auth state, profile, daily handle rotation
│   ├── pages/
│   │   ├── Login.tsx            # Boot sequence + Google OAuth
│   │   └── Terminal.tsx         # Main chat interface
│   ├── utils/
│   │   └── commandParser.ts     # Slash command parser
│   └── styles/
│       └── global.css           # Terminal theme variables
└── functions/
    └── src/
        └── index.ts             # Scheduled TTL cleanup + flood detection
```

## Firestore Schema

**`users/{uid}`**
```
handle        string   — pseudonym, regenerated on every new session/login
email         string
lastSeen      timestamp
banned        boolean
```

**`messages/{id}`**
```
uid           string
handle        string
text          string   — max 140 chars
timestamp     timestamp
expiresAt     timestamp — now + 30 min (also the Firestore TTL field)
```

Additional collections (`polls`, `suggestions`, `reports`) are referenced by the command parser and ready for implementation.

## Message Deletion (free-plan friendly)

Deletion is decoupled from visibility:

1. **Visibility** — clients query `expiresAt > now`, so a message vanishes from every screen the moment its 30 minutes are up. No server work required.
2. **Physical deletion** — a Firestore **native TTL policy** on `messages.expiresAt` hard-deletes documents (typically within 24h of expiry). TTL policies work on the free Spark plan and cost nothing to run. Enable via Console → Firestore → *Time-to-live*, collection group `messages`, field `expiresAt`.

## Cloud Functions (optional — Blaze plan only)

Scheduled functions require Cloud Scheduler, which needs the Blaze (pay-as-you-go) plan. On Spark, **skip deploying functions** — the TTL policy above covers cleanup.

| Function | Trigger | Behaviour |
|---|---|---|
| `scheduledCleanup` | Every 60 minutes | Batch-deletes messages where `expiresAt < now` (redundant with TTL policy) |
| `onMessageCreate` | Firestore write | Auto-bans user and deletes message if > 100 messages in 10 minutes |

## Slash Commands

Type any of these in the chat input:

| Command | Description |
|---|---|
| `/help` | Show command reference |
| `/report @Handle` | Flag a user for admin review |
| `/poll "Question"` | Start a 24-hour flash poll |
| `/vote yes\|no` | Cast a vote on the active poll |
| `/suggest "Idea"` | Submit a feature suggestion |
| `/whoami` | Show your current session identity |

All commands are fully wired to Firestore.

## Local Development

**Prerequisites:** Node 18+, Firebase CLI (`npm i -g firebase-tools`)

```bash
# Frontend
npm install
npm run dev          # http://localhost:5173

# Cloud Functions
cd functions
npm install
npm run build
npm run serve        # local emulator
```

> The dev server connects to the live Firebase project by default. Use `firebase emulators:start` if you want an isolated environment.

## Build & Deploy

```bash
# Type-check + bundle frontend
npm run build

# Free (Spark) plan — deploy hosting + rules only:
firebase deploy --only hosting,firestore:rules

# Blaze plan — deploy everything including functions:
firebase deploy
```

Hosting serves `dist/` as a SPA — all routes rewrite to `index.html`. See `docs/DEPLOYMENT.md` for the full deploy/verification checklist and `docs/ONBOARDING.md` for the user-outreach playbook.

## Security Rules Summary

- **Users**: authenticated reads; users manage only their own document and can never change their own `banned` flag
- **Messages**: authenticated reads; creates validated on `uid`, text length 1–140, and `expiresAt` capped at ~30 min; deletes blocked (TTL policy / functions only)
- **Polls**: votes may only increment counters and append the caller's own uid to `voters`, once
- **Domain whitelist**: any `upng.ac.pg` address (students + staff) enforced in `UserContext` before any profile is created

## PWA

The app is installable as a standalone PWA. Workbox caches static assets and applies a `networkFirst` strategy (10s timeout) for Firestore API calls, providing basic offline resilience.
