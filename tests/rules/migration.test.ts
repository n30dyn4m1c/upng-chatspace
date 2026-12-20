/**
 * scripts/migrate-2026-12.ts against old-shape data in the emulator: a dry
 * run writes nothing, --apply leaves users able to post and earlier voters
 * still counted as voted, and a second run changes nothing.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore as AdminDb } from 'firebase-admin/firestore'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { migrate, voterToken as nodeToken } from '../../scripts/migrate-2026-12'
import { voterToken } from '../../src/utils/voterToken'
import { vote } from '../../src/lib/writes'
import {
  ago,
  ahead,
  fs,
  HOUR,
  messageData,
  MIN,
  PROJECT_ID,
  seed,
  sendBatch,
  setupEnv,
  upng
} from './helpers'

let env: RulesTestEnvironment
let app: App
let admin: AdminDb

beforeAll(async () => {
  env = await setupEnv()
  // emulators:exec sets FIRESTORE_EMULATOR_HOST, so the Admin SDK talks to it
  app = initializeApp({ projectId: PROJECT_ID }, 'migration-test')
  admin = getFirestore(app)
})
afterAll(async () => {
  await deleteApp(app)
  await env.cleanup()
})
beforeEach(() => env.clearFirestore())

/** The data an old client left behind, before this update. */
async function seedOldWorld() {
  await seed(env, async (db) => {
    const profile = (handle: string) => ({
      handle,
      email: 'x@student.upng.ac.pg',
      banned: false,
      createdAt: ago(HOUR),
      lastSeen: ago(HOUR)
    })
    await setDoc(doc(db, 'users', 'alice'), profile('Silent_Kapul_42'))
    await setDoc(doc(db, 'users', 'bob'), profile('Swift_Muruk_17'))
    await setDoc(doc(db, 'users', 'carol'), profile('Silent_Kapul_42')) // same handle as alice
    await setDoc(doc(db, 'users', 'dave'), profile('weird handle'))
    await setDoc(doc(db, 'messages', 'm1'), {
      ...messageData('Silent_Kapul_42'),
      timestamp: ago(MIN),
      uid: 'alice',
      reported: false
    })
    await setDoc(doc(db, 'polls', 'p1'), {
      question: 'Library open late?',
      creatorHandle: 'Swift_Muruk_17',
      creatorUid: 'bob',
      yesVotes: 1,
      noVotes: 0,
      voters: ['alice'],
      createdAt: ago(MIN),
      expiresAt: ahead(HOUR)
    })
    await setDoc(doc(db, 'reports', 'r1'), {
      targetHandle: 'Swift_Muruk_17',
      reporterHandle: 'Silent_Kapul_42',
      resolved: true,
      createdAt: ago(MIN)
    })
    await setDoc(doc(db, 'reports', 'r2'), {
      targetHandle: 'Swift_Muruk_17',
      reporterHandle: 'Silent_Kapul_42',
      reporterUid: 'alice',
      resolved: false,
      createdAt: ago(MIN)
    })
    await setDoc(doc(db, 'suggestions', 's1'), {
      text: 'more chairs',
      submitterHandle: 'Swift_Muruk_17',
      submitterUid: 'bob',
      createdAt: ago(MIN)
    })
  })
}

async function snapshotAll() {
  const out: Record<string, unknown> = {}
  for (const name of ['users', 'handles', 'messages', 'polls', 'reports', 'suggestions']) {
    const snap = await admin.collection(name).get()
    for (const d of snap.docs) out[`${name}/${d.id}`] = d.data()
  }
  return out
}

describe('migrate-2026-12', () => {
  it('uses the same voter token as the client and the rules', async () => {
    expect(nodeToken('alice', 'p1')).toBe(await voterToken('alice', 'p1'))
  })

  it('dry run reports the work and writes nothing', async () => {
    await seedOldWorld()
    const before = await snapshotAll()
    const report = await migrate(admin, { apply: false })
    expect(report.users).toMatchObject({ total: 4, mapped: 2, withoutLastPostAt: 4 })
    expect(report.users.collisions).toHaveLength(1)
    expect(report.users.invalidHandles).toEqual(['dave'])
    expect(report.polls.fixed).toBe(1)
    expect(report.reports.statusAdded).toBe(2)
    expect(report.suggestions.statusAdded).toBe(1)
    expect(report.messages.withUid).toBe(1)
    expect(await snapshotAll()).toEqual(before)
  })

  it('old users cannot post before the migration (no mapping)', async () => {
    await seedOldWorld()
    await assertFails(
      sendBatch(fs(upng(env, 'bob')), 'bob', messageData('Swift_Muruk_17')).commit()
    )
  })

  it('--apply lets old users post, keeps votes, strips uids and adds status', async () => {
    await seedOldWorld()
    await migrate(admin, { apply: true, stripMessageUids: true })

    // Mapped users post with their current handle; the collision loser can't
    await assertSucceeds(
      sendBatch(fs(upng(env, 'alice')), 'alice', messageData('Silent_Kapul_42')).commit()
    )
    await assertSucceeds(
      sendBatch(fs(upng(env, 'bob')), 'bob', messageData('Swift_Muruk_17')).commit()
    )
    await assertFails(
      sendBatch(fs(upng(env, 'carol')), 'carol', messageData('Silent_Kapul_42')).commit()
    )

    // Poll: no creatorUid, voters are tokens, alice still counts as voted
    const poll = (await admin.doc('polls/p1').get()).data()!
    expect(poll.creatorUid).toBeUndefined()
    expect(poll.voters).toEqual([nodeToken('alice', 'p1')])
    await expect(vote(fs(upng(env, 'alice')), 'alice', 'p1', 'yes')).rejects.toThrow()
    await assertSucceeds(vote(fs(upng(env, 'bob')), 'bob', 'p1', 'no'))

    // Reports and suggestions now show in the admin console's 'open' query
    expect((await admin.doc('reports/r1').get()).get('status')).toBe('resolved')
    expect((await admin.doc('reports/r2').get()).get('status')).toBe('open')
    expect((await admin.doc('suggestions/s1').get()).get('status')).toBe('open')

    // Messages no longer carry uid
    const m1 = await getDoc(doc(fs(upng(env, 'bob')), 'messages', 'm1'))
    expect(Object.keys(m1.data()!).sort()).toEqual(
      ['expiresAt', 'handle', 'text', 'timestamp', 'type'].sort()
    )
  })

  it('is idempotent', async () => {
    await seedOldWorld()
    await migrate(admin, { apply: true, stripMessageUids: true })
    const after = await snapshotAll()
    const second = await migrate(admin, { apply: true, stripMessageUids: true })
    expect(second.users.mapped).toBe(0)
    expect(second.users.alreadyMapped).toBe(2)
    expect(second.polls.fixed + second.reports.statusAdded + second.messages.withUid).toBe(0)
    expect(await snapshotAll()).toEqual(after)
  })
})
