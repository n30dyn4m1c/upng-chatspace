/**
 * One-off data migration for the 2026-12 security update. Run by hand with
 * the Admin SDK, which bypasses security rules. DRY RUN by default.
 *
 *   # against the local emulator (safe, recommended first)
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run migrate -- --project upng-chatspace
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run migrate -- --project upng-chatspace --apply
 *
 *   # against the live project (needs Application Default Credentials)
 *   npm run migrate -- --project upng-chatspace                        # dry run
 *   npm run migrate -- --project upng-chatspace --apply --confirm-live
 *
 * What it does (see docs/DEPLOYMENT.md):
 *  - users: create the admin-only `handles/{handle}` mapping for every current
 *    handle, so old-shape profiles can post before their next rotation.
 *    Old fields stay. A missing `lastPostAt`/`lastPollAt` needs no backfill:
 *    the rules treat it as "never posted".
 *  - polls: drop `creatorUid` and turn raw-uid `voters` into per-poll voter
 *    tokens, so earlier voters still count as voted and the uids leave the
 *    readable doc.
 *  - reports / suggestions: add `status` ('open', or 'resolved' when an old
 *    report has `resolved: true`) so they show up in the admin console.
 *  - messages: count docs that still carry `uid`. The TTL policy deletes them
 *    within ~24 h of expiry. `--strip-message-uids` removes the field now.
 *
 * Idempotent: running it twice changes nothing the second time.
 */
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { initializeApp, applicationDefault, type App } from 'firebase-admin/app'
import {
  FieldValue,
  getFirestore,
  Timestamp,
  type DocumentReference,
  type Firestore
} from 'firebase-admin/firestore'

// Keep in step with src/utils/payloads.ts and src/utils/handle.ts
const HANDLE_MAPPING_TTL_MS = 7 * 24 * 60 * 60 * 1000
const HANDLE_PATTERN =
  /^(Silent|Swift|Ghost|Feral|Lone|Dark|Wild|Hidden|Quiet|Bright|Neon|Static|Rogue|Echo|Midnight|Electric|Solar|Shadow)_(Kapul|Muruk|Magani|Pisin|Torosel|Rokrok|Kindam|Pukpuk|Sinek|Kumul|Guria|Taragau)_[1-9][0-9]$/
const TOKEN_PATTERN = /^[0-9a-f]{64}$/

export interface MigrationOptions {
  apply: boolean
  stripMessageUids?: boolean
  now?: number
  log?: (line: string) => void
}

export interface MigrationReport {
  users: {
    total: number
    mapped: number
    alreadyMapped: number
    collisions: string[]
    invalidHandles: string[]
    withoutLastPostAt: number
  }
  polls: { total: number; fixed: number }
  reports: { total: number; statusAdded: number }
  suggestions: { total: number; statusAdded: number }
  messages: { total: number; withUid: number; stripped: number }
}

/** Same token as src/utils/voterToken.ts and the rules' hashing.sha256. */
export function voterToken(uid: string, pollId: string): string {
  return createHash('sha256').update(`${uid}/${pollId}`).digest('hex')
}

/** Collects writes and commits them in batches of 400 (the limit is 500). */
class Writer {
  private ops: ((b: FirebaseFirestore.WriteBatch) => void)[] = []
  private db: Firestore
  private apply: boolean
  constructor(db: Firestore, apply: boolean) {
    this.db = db
    this.apply = apply
  }
  set(ref: DocumentReference, data: FirebaseFirestore.DocumentData) {
    this.ops.push((b) => b.set(ref, data))
  }
  update(
    ref: DocumentReference,
    data: FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>
  ) {
    this.ops.push((b) => b.update(ref, data))
  }
  async flush() {
    if (!this.apply) return
    for (let i = 0; i < this.ops.length; i += 400) {
      const batch = this.db.batch()
      this.ops.slice(i, i + 400).forEach((op) => op(batch))
      await batch.commit()
    }
    this.ops = []
  }
}

export async function migrate(db: Firestore, options: MigrationOptions): Promise<MigrationReport> {
  const { apply, stripMessageUids = false, now = Date.now(), log = () => {} } = options
  const w = new Writer(db, apply)
  const verb = apply ? '' : '(dry run) would '

  /* ---- users → handles */
  const users = await db.collection('users').get()
  const report: MigrationReport = {
    users: {
      total: users.size,
      mapped: 0,
      alreadyMapped: 0,
      collisions: [],
      invalidHandles: [],
      withoutLastPostAt: 0
    },
    polls: { total: 0, fixed: 0 },
    reports: { total: 0, statusAdded: 0 },
    suggestions: { total: 0, statusAdded: 0 },
    messages: { total: 0, withUid: 0, stripped: 0 }
  }
  // Mappings created in this run, so two users holding one handle are caught
  const claimed = new Map<string, string>()
  for (const user of users.docs) {
    const handle = user.get('handle')
    if (!('lastPostAt' in user.data())) report.users.withoutLastPostAt++
    if (typeof handle !== 'string' || !HANDLE_PATTERN.test(handle)) {
      report.users.invalidHandles.push(user.id)
      continue
    }
    const ref = db.doc(`handles/${handle}`)
    const existing = await ref.get()
    const live = existing.exists && (existing.get('expiresAt') as Timestamp).toMillis() > now
    const holder = claimed.get(handle) ?? (live ? (existing.get('uid') as string) : undefined)
    if (holder === user.id) {
      report.users.alreadyMapped++
      continue
    }
    if (holder) {
      // Two profiles show this handle. The second keeps it on their profile
      // but can't post until their next login rotates them to a fresh one.
      report.users.collisions.push(`${handle}: ${holder} keeps it, ${user.id} must rotate`)
      continue
    }
    claimed.set(handle, user.id)
    w.set(ref, {
      uid: user.id,
      createdAt: Timestamp.fromMillis(now),
      expiresAt: Timestamp.fromMillis(now + HANDLE_MAPPING_TTL_MS)
    })
    report.users.mapped++
  }
  log(
    `users: ${users.size} profiles, ${verb}map ${report.users.mapped} handles, ` +
      `${report.users.alreadyMapped} already mapped, ${report.users.collisions.length} collisions, ` +
      `${report.users.invalidHandles.length} invalid handles, ` +
      `${report.users.withoutLastPostAt} without lastPostAt (fine: treated as never posted)`
  )
  for (const c of report.users.collisions) log(`  collision ${c}`)

  /* ---- polls: drop creatorUid, tokenise voters */
  const polls = await db.collection('polls').get()
  report.polls.total = polls.size
  for (const poll of polls.docs) {
    const voters: unknown[] = poll.get('voters') ?? []
    const rawUids = voters.filter((v) => typeof v === 'string' && !TOKEN_PATTERN.test(v))
    if (rawUids.length === 0 && poll.get('creatorUid') === undefined) continue
    const tokens = voters.map((v) =>
      typeof v === 'string' && !TOKEN_PATTERN.test(v) ? voterToken(v, poll.id) : v
    )
    w.update(poll.ref, { voters: [...new Set(tokens)], creatorUid: FieldValue.delete() })
    report.polls.fixed++
  }
  log(`polls: ${polls.size}, ${verb}remove creatorUid / tokenise voters on ${report.polls.fixed}`)

  /* ---- reports / suggestions: status */
  for (const name of ['reports', 'suggestions'] as const) {
    const snap = await db.collection(name).get()
    report[name].total = snap.size
    for (const d of snap.docs) {
      if (d.get('status') !== undefined) continue
      w.update(d.ref, { status: d.get('resolved') === true ? 'resolved' : 'open' })
      report[name].statusAdded++
    }
    log(`${name}: ${snap.size}, ${verb}add status to ${report[name].statusAdded}`)
  }

  /* ---- messages: uid count, optional strip */
  const messages = await db.collection('messages').get()
  report.messages.total = messages.size
  for (const m of messages.docs) {
    if (m.get('uid') === undefined) continue
    report.messages.withUid++
    if (stripMessageUids) {
      w.update(m.ref, { uid: FieldValue.delete(), reported: FieldValue.delete() })
      report.messages.stripped++
    }
  }
  log(
    `messages: ${messages.size}, ${report.messages.withUid} still carry uid` +
      (stripMessageUids
        ? `, ${verb}strip ${report.messages.stripped}`
        : ' (the TTL policy deletes them within ~24 h; --strip-message-uids removes the field now)')
  )

  await w.flush()
  log(apply ? 'Applied.' : 'Dry run: nothing written. Re-run with --apply to write.')
  return report
}

/* ------------------------------------------------------------------ CLI */

async function main(argv: string[]) {
  const flag = (name: string) => argv.includes(name)
  const projectIndex = argv.indexOf('--project')
  const projectId = projectIndex >= 0 ? argv[projectIndex + 1] : undefined
  if (!projectId) {
    console.error(
      'Usage: migrate-2026-12 --project <id> [--apply] [--strip-message-uids] [--confirm-live]'
    )
    process.exit(2)
  }
  const emulator = process.env.FIRESTORE_EMULATOR_HOST
  const apply = flag('--apply')
  console.log(`Target: ${emulator ? `EMULATOR at ${emulator}` : 'LIVE'} project "${projectId}"`)
  if (apply && !emulator && !flag('--confirm-live')) {
    console.error('Refusing to write to a live project without --confirm-live.')
    process.exit(2)
  }

  const app: App = emulator
    ? initializeApp({ projectId })
    : initializeApp({ projectId, credential: applicationDefault() })
  await migrate(getFirestore(app), {
    apply,
    stripMessageUids: flag('--strip-message-uids'),
    log: (line) => console.log(line)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
