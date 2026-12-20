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

## 2. Before the 2026-12 security update: rehearse on the emulator

This release changes the data shape *and* the rules together, so the new client
and the old rules don't work with each other (and the old client doesn't work
with the new rules). Rehearse first:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run test:rules && npm run build
npm run emulators                                   # terminal 1
VITE_USE_EMULATORS=1 npm run dev                    # terminal 2: click through sign-in, send, poll, report
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run migrate -- --project upng-chatspace           # dry run
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run migrate -- --project upng-chatspace --apply
```

## 3. Deploy — safe order

Do this at a quiet time (for example late evening). Old clients (a cached PWA)
will fail writes from the moment the new rules are live until they reload;
that short window is accepted.

1. **TTL policies** (harmless, do them first — see step 4).
2. **Hosting first**, so new clients are being served when the rules flip:
   ```bash
   npm run build
   npx firebase deploy --only hosting --project upng-chatspace
   ```
3. **Rules right after** (within a minute or two — between the two deploys the
   new client can't send messages against the old rules):
   ```bash
   npx firebase deploy --only firestore:rules --project upng-chatspace
   ```
4. **Migration** (step 5), straight after the rules.
5. Run the smoke test in section 6.

**Through CI instead:** merging to `master` runs the checks and then
`firebase deploy --only hosting,firestore:rules` in one command, which puts
the two deploys seconds apart. That is fine too; run the migration right after
the workflow finishes. Don't merge until you're ready to do the migration.

Do **not** deploy `firestore:indexes` from the CLI unless you mean to: the CLI
may offer to delete indexes created in the console. The one composite index in
`firestore.indexes.json` is only needed by the optional Blaze flood-check
function.

## 4. TTL policies (free on Spark)

Console → **Firestore → Time-to-live (TTL)** → *Create policy*, three times:

| Collection group | Timestamp field | Why |
|---|---|---|
| `messages` | `expiresAt` | Messages, 30 min after posting |
| `polls` | `expiresAt` | Polls, 24 h after creation |
| `handles` | `expiresAt` | Handle → account mappings, 7 days after the handle was claimed. Without this policy the mappings (which link a handle to a uid) are kept forever. |

Or via CLI:

```bash
for g in messages polls handles; do
  gcloud firestore fields ttls update expiresAt \
    --collection-group=$g --enable-ttl --project=upng-chatspace
done
```

TTL deletion typically happens within 24 hours of expiry. Clients hide expired
messages and polls instantly via the `expiresAt > now` query filter, and the
rules treat an expired handle mapping as free, so TTL is only garbage
collection. TTL deletes are free of charge.

## 5. Data migration (live)

`scripts/migrate-2026-12.ts` adds handle mappings for existing profiles,
removes uids from polls (voters become per-poll tokens), adds `status` to old
reports and suggestions, and counts messages still carrying `uid`. See the
README for details. It is idempotent.

It needs Application Default Credentials for an account with Firestore access
on the project:

```bash
gcloud auth application-default login
# 1. Dry run: read-only, prints what it would change
npm run migrate -- --project upng-chatspace
# 2. Apply (both flags are required for a live project)
npm run migrate -- --project upng-chatspace --apply --confirm-live
# Optional: remove uid from messages now rather than letting TTL drain them
npm run migrate -- --project upng-chatspace --apply --confirm-live --strip-message-uids
# 3. A second dry run should report nothing left to do
npm run migrate -- --project upng-chatspace
```

Users listed as collisions or with invalid handles are not stuck: their next
login draws a fresh handle and claims it. Reads cost one read per document in
`users`, `polls`, `reports`, `suggestions` and `messages` (plus one per user
for the `handles` check) — check the Spark daily quota first if the
collections are large.

## Admin bootstrap

1. The admin signs in to the app once with their UPNG account.
2. Console → Authentication → Users → copy their **User UID**.
3. Console → Firestore → Data → *Start collection* `admins` → Document ID =
   that uid → add a field such as `note` (string) `"moderator"` → Save.
4. They reload the app: an **Admin** link appears; `/admin` shows open reports
   with the reported handle resolved to an email, plus Ban/Unban and Resolve.

To remove an admin, delete their `admins/{uid}` doc. Admins can also still ban
from the console by setting `banned: true` on `users/{uid}`.

## Rollback

If something is badly wrong after the deploy:

1. Find the previous release in Console → Hosting → *Release history* →
   **Rollback**, or redeploy the previous commit's build.
2. Redeploy the previous rules: Console → Firestore → Rules → history → pick
   the previous version → *Publish*; or from a checkout of the previous commit,
   `npx firebase deploy --only firestore:rules --project upng-chatspace`.
3. Roll back hosting and rules together — each only works with its partner.
   Migrated data stays compatible with the old client: old fields were kept,
   and the extra `handles` and `status` data are ignored by it. (Old-client
   votes on migrated polls compare raw uids against tokens, so a user could
   vote twice on a poll that was open during the migration.)

## 6. Post-deploy smoke test (10 minutes)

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
6a. `/report @<other handle>` → as an admin, open `/admin` → the report shows
   the other account's email → Resolve it.
6b. Firestore → Data → open a new message and poll: no `uid`, no email.
7. On a phone: open the site, confirm the input doesn't zoom-jump, the
   `[SEND]` button works, and "Add to Home Screen" installs the PWA.
8. Wait past a message's 30-minute expiry → message disappears and the "signals lost" notice shows.
9. Next day: check Firestore → Data → expired docs actually deleted by TTL.

## 7. Ongoing monitoring (weekly, 5 minutes)

- Firestore → Usage: reads/writes vs Spark quota.
- Authentication → Users: growth = adoption signal.
- `/admin`: triage open reports and suggestions; ban or unban from there.

## Rough free-quota budget

Spark allows ~50k document reads/day. Each active client costs roughly
(initial 50-message read) + (1 read per new message broadcast). As a rule of
thumb, ~100 daily users exchanging ~1,000 messages/day lands well inside
quota. If you outgrow it, that's a good problem — Blaze at this usage would
cost cents per month.
