/**
 * Problems 2, 4, 5, 6 and 8: messages carry no stable id, can only be posted
 * under your own live handle by a non-banned UPNG user, are strictly shaped,
 * and are rate-limited by the server.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch
} from 'firebase/firestore'
import {
  ago,
  ahead,
  claimHandle,
  fs,
  HOUR,
  messageData,
  MIN,
  seed,
  seedUser,
  sendBatch,
  setupEnv,
  upng
} from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
})
afterAll(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const H = 'Silent_Kapul_42'
const alice = () => fs(upng(env, 'alice'))

describe('posting a message', () => {
  it('[P2 allow] a uid-free message, batched with the rate-limit stamp, is accepted', async () => {
    await seedUser(env, 'alice')
    const { ref, commit } = sendBatch(alice(), 'alice', messageData(H))
    await assertSucceeds(commit())
    const stored = await getDoc(ref)
    expect(Object.keys(stored.data() ?? {}).sort()).toEqual(
      ['expiresAt', 'handle', 'text', 'timestamp', 'type'].sort()
    )
  })

  it("[P2 deny] a message can't carry the author's uid", async () => {
    await seedUser(env, 'alice')
    await assertFails(sendBatch(alice(), 'alice', messageData(H, { uid: 'alice' })).commit())
  })

  it("[P2 deny] a message can't carry any other stable id (e.g. email)", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      sendBatch(alice(), 'alice', messageData(H, { email: 'alice@student.upng.ac.pg' })).commit()
    )
  })

  it('[P4 allow] an unbanned user can post', async () => {
    await seedUser(env, 'alice', { banned: false })
    await assertSucceeds(sendBatch(alice(), 'alice', messageData(H)).commit())
  })

  it("[P4 deny] a banned user can't post through the SDK", async () => {
    await seedUser(env, 'alice', { banned: true })
    await assertFails(sendBatch(alice(), 'alice', messageData(H)).commit())
  })

  it("[P4 deny] a user without a profile can't post", async () => {
    await assertFails(sendBatch(alice(), 'alice', messageData(H), { skipStamp: true }).commit())
  })

  it('[P5 allow] posting under your own live handle works', async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(sendBatch(alice(), 'alice', messageData(H)).commit())
  })

  it("[P5 deny] you can't post as someone else's handle", async () => {
    await seedUser(env, 'alice')
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await assertFails(sendBatch(alice(), 'alice', messageData('Wild_Muruk_10')).commit())
  })

  it("[P5 deny] you can't post under a handle whose live mapping belongs to someone else", async () => {
    await seedUser(env, 'alice', { mappedTo: 'bob' })
    await assertFails(sendBatch(alice(), 'alice', messageData(H)).commit())
  })

  it('[P5 deny] an old-shape profile (no mapping yet) must rotate before posting', async () => {
    await seedUser(env, 'alice', { oldShape: true })
    await assertFails(sendBatch(alice(), 'alice', messageData(H)).commit())
    await assertSucceeds(claimHandle(alice(), 'alice', 'Swift_Pisin_31'))
    await assertSucceeds(sendBatch(alice(), 'alice', messageData('Swift_Pisin_31')).commit())
  })

  it("[P5 deny] you can't fake a system notice", async () => {
    await seedUser(env, 'alice')
    await assertFails(sendBatch(alice(), 'alice', messageData(H, { type: 'system' })).commit())
  })

  it("[P5 deny] you can't post as a made-up handle", async () => {
    await seedUser(env, 'alice')
    await assertFails(sendBatch(alice(), 'alice', messageData('SYSTEM')).commit())
  })
})

describe('[P6] message fields are strictly validated', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['a client-chosen timestamp', { timestamp: ago(HOUR) }],
    ['a timestamp that is not a timestamp', { timestamp: 'now' }],
    ['an expiresAt in the past', { expiresAt: ago(MIN) }],
    ['an expiresAt equal to now or earlier (lower bound)', { expiresAt: Timestamp.fromMillis(0) }],
    ['an expiresAt beyond 35 minutes', { expiresAt: ahead(36 * MIN) }],
    ['an expiresAt a year out', { expiresAt: ahead(365 * 24 * HOUR) }],
    ['a missing type', { type: undefined }],
    ['an unknown type', { type: 'announcement' }],
    ['a pre-set reported flag', { reported: true }],
    ['an unknown extra field', { pinned: true }],
    ['empty text', { text: '' }],
    ['text over 140 characters', { text: 'x'.repeat(141) }],
    ['non-string text', { text: 42 }]
  ]

  it('[P6 allow] exactly 140 characters and a 30-minute expiry are fine', async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(
      sendBatch(alice(), 'alice', messageData(H, { text: 'x'.repeat(140) })).commit()
    )
  })

  for (const [label, patch] of cases) {
    it(`[P6 deny] rejects ${label}`, async () => {
      await seedUser(env, 'alice')
      const data: Record<string, unknown> = { ...messageData(H), ...patch }
      for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k]
      await assertFails(sendBatch(alice(), 'alice', data).commit())
    })
  }

  it("[P6 deny] messages can't be edited or deleted by clients", async () => {
    await seedUser(env, 'alice')
    const { ref, commit } = sendBatch(alice(), 'alice', messageData(H))
    await commit()
    await assertFails(updateDoc(ref, { text: 'edited' }))
    await assertFails(updateDoc(ref, { expiresAt: ahead(24 * HOUR) }))
    await assertFails(deleteDoc(ref))
  })
})

describe('[P8] the server enforces the send rate limit', () => {
  it('[P8 allow] a send more than 2 s after the previous one is accepted', async () => {
    await seedUser(env, 'alice', { lastPostAt: ago(10_000) })
    await assertSucceeds(sendBatch(alice(), 'alice', messageData(H)).commit())
  })

  it('[P8 deny] a plain addDoc that skips the rate-limit stamp is rejected', async () => {
    await seedUser(env, 'alice')
    await assertFails(addDoc(collection(alice(), 'messages'), messageData(H)))
  })

  it('[P8 deny] a send within 2 s of the previous one is rejected', async () => {
    await seedUser(env, 'alice', { lastPostAt: ago(500) })
    await assertFails(sendBatch(alice(), 'alice', messageData(H)).commit())
  })

  it('[P8 deny] back-to-back sends: the second is rejected', async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(sendBatch(alice(), 'alice', messageData(H)).commit())
    await assertFails(sendBatch(alice(), 'alice', messageData(H)).commit())
  })

  it("[P8 deny] two messages can't share one stamp in a single batch", async () => {
    await seedUser(env, 'alice')
    const db = alice()
    const b = writeBatch(db)
    const one = doc(collection(db, 'messages'))
    const two = doc(collection(db, 'messages'))
    b.set(one, messageData(H))
    b.set(two, messageData(H))
    b.update(doc(db, 'users', 'alice'), { lastPostAt: serverTimestamp(), lastPostId: one.id })
    await assertFails(b.commit())
  })

  it('[P8 deny] the stamp must name the message being created', async () => {
    await seedUser(env, 'alice')
    await assertFails(sendBatch(alice(), 'alice', messageData(H), { stampId: 'other' }).commit())
  })
})

describe('reading the feed', () => {
  it('[P2 allow] any UPNG user can read a message, and it has no uid', async () => {
    await seedUser(env, 'alice')
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    const { ref, commit } = sendBatch(alice(), 'alice', messageData(H))
    await commit()
    const snap = await assertSucceeds(getDoc(doc(fs(upng(env, 'bob')), 'messages', ref.id)))
    expect(snap.data()).not.toHaveProperty('uid')
  })

  it('[P2 allow] legacy messages that still carry uid stay readable until TTL drains them', async () => {
    await seedUser(env, 'alice')
    await seed(env, (db) =>
      setDoc(doc(db, 'messages', 'legacy'), {
        ...messageData(H),
        timestamp: ago(MIN),
        uid: 'alice',
        reported: false
      })
    )
    await assertSucceeds(getDoc(doc(alice(), 'messages', 'legacy')))
  })
})
