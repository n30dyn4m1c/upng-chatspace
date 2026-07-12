# Deployment & Verification Checklist

The app was last deployed months ago, so treat this as a full health-check + redeploy. Everything below works on the **free Spark plan** unless marked otherwise.

## 0. Prerequisites (once per machine)

```bash
npm i -g firebase-tools
firebase login
firebase use upng-chatspace   # confirm the right project is active
```

## 1. Firebase Console health check (before deploying)

Go to https://console.firebase.google.com → project **upng-chatspace**:

1. **Authentication → Sign-in method** — Google provider still **enabled**.
2. **Authentication → Settings → Authorized domains** — must include
   `upng-chatspace.web.app`, `upng-chatspace.firebaseapp.com`, and any custom
   domain. Sign-in popups fail silently on unauthorized domains.
3. **Firestore → Data** — confirm the database still exists and check whether
   old `messages` documents piled up (if the scheduled cleanup never ran on
   Spark, there may be thousands of stale docs — the TTL policy in step 3 will
   drain them).
4. **Firestore → Usage** — check you are not near Spark quotas
   (50k reads / 20k writes / 20k deletes per day).
5. **Hosting** — note the current live release date so you can confirm the new
   deploy replaced it.

## 2. Build and deploy

```bash
npm install
npm run build                                  # tsc + vite build → dist/
firebase deploy --only hosting,firestore:rules # Spark plan
# firebase deploy                              # Blaze plan (adds functions)
```

If `firebase deploy` complains about functions on the Spark plan, always use
the `--only hosting,firestore:rules` form — functions are optional (see README).

## 3. Enable the Firestore TTL policy (replaces the cleanup function)

Console → **Firestore → Time-to-live (TTL)** → *Create policy*:

- Collection group: `messages`
- Timestamp field: `expiresAt`

Or via CLI:

```bash
gcloud firestore fields ttls update expiresAt \
  --collection-group=messages --enable-ttl --project=upng-chatspace
```

TTL deletion typically happens within 24 hours of expiry. That is fine:
clients hide expired messages instantly via the `expiresAt > now` query
filter, so users never see them; TTL is only garbage collection. TTL deletes
are free of charge (they don't count against the delete quota).

Optionally repeat for the `polls` collection group on `expiresAt`.

## 4. Composite index check

The message query (`where expiresAt > now` + `orderBy expiresAt desc`) uses a
single-field index and needs nothing. The polls query is the same shape. If
the browser console ever shows a `failed-precondition` Firestore error with an
index-creation link, click the link, wait for the index to build, reload.

## 5. Post-deploy smoke test (10 minutes)

1. Open `https://upng-chatspace.web.app` in a normal window → boot sequence
   plays → sign in with a `upng.ac.pg` Google account → you land in the
   terminal with a welcome line naming your handle.
2. Open a second **incognito** window, sign in with another account (or same
   account — different session) → confirm a **different handle** is assigned.
3. Send a message in one window → it appears in the other within ~1 second.
4. Try signing in with a non-UPNG Gmail → `ACCESS DENIED` and signed out.
5. `[EXIT]` then sign back in → handle changed (per-session rotation).
6. Run `/help`, `/whoami`, `/poll "Test?"`, `/vote yes` in one window; confirm
   the poll bar renders in both and a second `/vote yes` is rejected.
7. On a phone: open the site, confirm the input doesn't zoom-jump, the
   `[SEND]` button works, and "Add to Home Screen" installs the PWA.
8. Wait past a message's 30-minute expiry (or temporarily lower `TTL_MS` in a
   local build) → message disappears and the "signals lost" notice shows.
9. Next day: check Firestore → Data → expired docs actually deleted by TTL.

## 6. Ongoing monitoring (weekly, 5 minutes)

- Firestore → Usage: reads/writes vs Spark quota.
- Authentication → Users: growth = adoption signal.
- Firestore → `reports` and `suggestions` collections: triage user reports
  (set `banned: true` on a user doc manually from the console to ban).

## Rough free-quota budget

Spark allows ~50k document reads/day. Each active client costs roughly
(initial 50-message read) + (1 read per new message broadcast). As a rule of
thumb, ~100 daily users exchanging ~1,000 messages/day lands well inside
quota. If you outgrow it, that's a good problem — Blaze at this usage would
cost cents per month.
