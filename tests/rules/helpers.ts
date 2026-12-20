import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import {
  doc,
  setDoc,
  Timestamp,
  serverTimestamp,
  writeBatch,
  collection,
  type Firestore
} from 'firebase/firestore'

export const PROJECT_ID = 'demo-upng-chatspace'

export const MIN = 60_000
export const HOUR = 60 * MIN

export const ago = (ms: number) => Timestamp.fromMillis(Date.now() - ms)
export const ahead = (ms: number) => Timestamp.fromMillis(Date.now() + ms)

/** One emulator environment per test file, with the repo's current rules. */
export async function setupEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8') }
  })
}

type Ctx = RulesTestContext
type Db = Firestore

/* ------------------------------------------------------------------ identities */

/** Verified UPNG account (students and staff both live under upng.ac.pg). */
export const upng = (env: RulesTestEnvironment, uid: string): Ctx =>
  env.authenticatedContext(uid, { email: `${uid}@student.upng.ac.pg`, email_verified: true })

/** Verified Google account outside UPNG. */
export const outsider = (env: RulesTestEnvironment, uid = 'outsider'): Ctx =>
  env.authenticatedContext(uid, { email: `${uid}@gmail.com`, email_verified: true })

/** UPNG address whose ownership Google has not verified. */
export const unverified = (env: RulesTestEnvironment, uid = 'unverified'): Ctx =>
  env.authenticatedContext(uid, { email: `${uid}@upng.ac.pg`, email_verified: false })

/** Look-alike domain that ends in "upng.ac.pg" without being a subdomain of it. */
export const lookalike = (env: RulesTestEnvironment, uid = 'lookalike'): Ctx =>
  env.authenticatedContext(uid, { email: `${uid}@notupng.ac.pg`, email_verified: true })

export const anon = (env: RulesTestEnvironment): Ctx => env.unauthenticatedContext()

export const fs = (ctx: Ctx): Db => ctx.firestore() as unknown as Db

/* ------------------------------------------------------------------ seeding */

export interface SeedUser {
  handle?: string
  banned?: boolean
  lastPostAt?: Timestamp
  lastPollAt?: Timestamp
  /** Old-shape doc from before this update: no mapping, no rate-limit fields. */
  oldShape?: boolean
  /** Mapping owner, if the handle is mapped to someone else. */
  mappedTo?: string | null
  mappingExpiresAt?: Timestamp
}

export async function seed(
  env: RulesTestEnvironment,
  fn: (db: Db) => Promise<unknown>
): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await fn(fs(ctx))
  })
}

/** Create `users/{uid}` (and by default its live `handles` mapping). */
export async function seedUser(
  env: RulesTestEnvironment,
  uid: string,
  opts: SeedUser = {}
): Promise<string> {
  const handle = opts.handle ?? 'Silent_Kapul_42'
  await seed(env, async (db) => {
    const data: Record<string, unknown> = {
      handle,
      email: `${uid}@student.upng.ac.pg`,
      banned: opts.banned ?? false,
      createdAt: ago(HOUR),
      lastSeen: ago(HOUR)
    }
    if (opts.lastPostAt) data.lastPostAt = opts.lastPostAt
    if (opts.lastPollAt) data.lastPollAt = opts.lastPollAt
    await setDoc(doc(db, 'users', uid), data)
    const mappedTo = opts.mappedTo === undefined ? (opts.oldShape ? null : uid) : opts.mappedTo
    if (mappedTo) {
      await setDoc(doc(db, 'handles', handle), {
        uid: mappedTo,
        createdAt: ago(HOUR),
        expiresAt: opts.mappingExpiresAt ?? ahead(6 * 24 * HOUR)
      })
    }
  })
  return handle
}

export async function seedAdmin(env: RulesTestEnvironment, uid: string): Promise<void> {
  await seedUser(env, uid, { handle: 'Quiet_Guria_77' })
  await seed(env, (db) => setDoc(doc(db, 'admins', uid), { note: 'test admin' }))
}

/* ------------------------------------------------------------------ payloads */

export function messageData(handle: string, extra: Record<string, unknown> = {}) {
  return {
    handle,
    text: 'hello campus',
    timestamp: serverTimestamp(),
    expiresAt: ahead(30 * MIN),
    type: 'user',
    ...extra
  }
}

/** The legitimate send: message + rate-limit stamp, in one batch. */
export function sendBatch(
  db: Db,
  uid: string,
  data: Record<string, unknown>,
  opts: { stampId?: string; skipStamp?: boolean } = {}
) {
  const ref = doc(collection(db, 'messages'))
  const b = writeBatch(db)
  b.set(ref, data)
  if (!opts.skipStamp) {
    b.update(doc(db, 'users', uid), {
      lastPostAt: serverTimestamp(),
      lastPostId: opts.stampId ?? ref.id
    })
  }
  return { ref, commit: () => b.commit() }
}

export function pollData(handle: string, extra: Record<string, unknown> = {}) {
  return {
    question: 'Library open late this week?',
    creatorHandle: handle,
    yesVotes: 0,
    noVotes: 0,
    voters: [],
    createdAt: serverTimestamp(),
    expiresAt: ahead(24 * HOUR),
    ...extra
  }
}

export function pollBatch(
  db: Db,
  uid: string,
  data: Record<string, unknown>,
  opts: { skipStamp?: boolean } = {}
) {
  const ref = doc(collection(db, 'polls'))
  const b = writeBatch(db)
  b.set(ref, data)
  if (!opts.skipStamp) {
    b.update(doc(db, 'users', uid), { lastPollAt: serverTimestamp(), lastPollId: ref.id })
  }
  return { ref, commit: () => b.commit() }
}

/** New identity: `handles` claim + `users.handle`, in one batch. */
export function claimHandle(
  db: Db,
  uid: string,
  handle: string,
  opts: { create?: Record<string, unknown>; expiresAt?: Timestamp; skipUser?: boolean } = {}
) {
  const b = writeBatch(db)
  b.set(doc(db, 'handles', handle), {
    uid,
    createdAt: serverTimestamp(),
    expiresAt: opts.expiresAt ?? ahead(7 * 24 * HOUR)
  })
  if (opts.create) {
    b.set(doc(db, 'users', uid), { handle, ...opts.create })
  } else if (!opts.skipUser) {
    b.update(doc(db, 'users', uid), { handle, lastSeen: serverTimestamp() })
  }
  return b.commit()
}

export function newUserData(uid: string, extra: Record<string, unknown> = {}) {
  return {
    email: `${uid}@student.upng.ac.pg`,
    banned: false,
    createdAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
    ...extra
  }
}
