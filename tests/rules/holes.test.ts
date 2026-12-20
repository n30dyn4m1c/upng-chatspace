/**
 * Review problems 1–9, reproduced exactly as an attacker could exploit them
 * against the rules from commit 9ea3f1f: the Firebase SDK, the public web
 * config, and the old document shapes (messages and polls carrying uids).
 * Every one of these must be denied.
 */
import { afterAll, beforeAll, beforeEach, describe } from 'vitest'
import { assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc
} from 'firebase/firestore'
import { it } from './pending'
import { ago, ahead, fs, HOUR, MIN, outsider, seed, seedUser, setupEnv, upng } from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
})
afterAll(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const alice = () => fs(upng(env, 'alice'))

/** A message in the shape the pre-update client sends. */
const legacyMessage = (uid: string, extra: Record<string, unknown> = {}) => ({
  uid,
  handle: 'Silent_Kapul_42',
  text: 'hi',
  timestamp: serverTimestamp(),
  expiresAt: ahead(30 * MIN),
  type: 'user',
  reported: false,
  ...extra
})

describe('exploits from the review', () => {
  it('[P1 deny] exploit: read any profile to map a handle to an email', async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await seedUser(env, 'alice')
    await assertFails(getDoc(doc(alice(), 'users', 'bob')))
  })

  it('[P2 deny] exploit: post a message that stamps the stable uid', async () => {
    await seedUser(env, 'alice')
    await assertFails(addDoc(collection(alice(), 'messages'), legacyMessage('alice')))
  })

  it('[P3 deny] exploit: a gmail.com account posts straight through the SDK', async () => {
    await assertFails(
      addDoc(collection(fs(outsider(env)), 'messages'), legacyMessage('outsider'))
    )
  })

  it('[P4 deny] exploit: a banned user keeps posting through the SDK', async () => {
    await seedUser(env, 'alice', { banned: true })
    await assertFails(addDoc(collection(alice(), 'messages'), legacyMessage('alice')))
  })

  it("[P5 deny] exploit: post under someone else's handle", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      addDoc(collection(alice(), 'messages'), legacyMessage('alice', { handle: 'Wild_Muruk_10' }))
    )
  })

  it('[P5 deny] exploit: fake a system notice', async () => {
    await seedUser(env, 'alice')
    await assertFails(
      addDoc(
        collection(alice(), 'messages'),
        legacyMessage('alice', { type: 'system', handle: 'SYSTEM' })
      )
    )
  })

  it('[P6 deny] exploit: backdated timestamp, pre-set reported flag and extra fields', async () => {
    await seedUser(env, 'alice')
    await assertFails(
      addDoc(
        collection(alice(), 'messages'),
        legacyMessage('alice', { timestamp: ago(HOUR), reported: true, pinned: true })
      )
    )
  })

  it('[P6 deny] exploit: an expiresAt already in the past (no lower bound)', async () => {
    await seedUser(env, 'alice')
    await assertFails(
      addDoc(
        collection(alice(), 'messages'),
        legacyMessage('alice', { expiresAt: Timestamp.fromMillis(0) })
      )
    )
  })

  it('[P7 deny] exploit: create a poll with stuffed counters and a year-long expiry', async () => {
    await seedUser(env, 'alice')
    await assertFails(
      addDoc(collection(alice(), 'polls'), {
        question: 'Rigged?',
        creatorUid: 'alice',
        creatorHandle: 'Silent_Kapul_42',
        yesVotes: 999,
        noVotes: 0,
        voters: [],
        createdAt: serverTimestamp(),
        expiresAt: ahead(365 * 24 * HOUR)
      })
    )
  })

  it('[P7 deny] exploit: one vote that adds 50 to a counter', async () => {
    await seedUser(env, 'alice')
    await seed(env, (db) =>
      setDoc(doc(db, 'polls', 'p1'), {
        question: 'Library open late?',
        creatorUid: 'x',
        creatorHandle: 'Quiet_Guria_77',
        yesVotes: 0,
        noVotes: 0,
        voters: [],
        createdAt: ago(MIN),
        expiresAt: ahead(HOUR)
      })
    )
    await assertFails(
      updateDoc(doc(alice(), 'polls', 'p1'), { yesVotes: 50, voters: arrayUnion('alice') })
    )
  })

  it('[P8 deny] exploit: flood three messages back to back', async () => {
    await seedUser(env, 'alice')
    const col = collection(alice(), 'messages')
    await assertFails(
      (async () => {
        for (let i = 0; i < 3; i++) await addDoc(col, legacyMessage('alice'))
      })()
    )
  })

  it('[P9 deny] exploit: rewrite your own email and createdAt', async () => {
    await seedUser(env, 'alice')
    await assertFails(
      updateDoc(doc(alice(), 'users', 'alice'), {
        email: 'someone.else@upng.ac.pg',
        createdAt: Timestamp.fromMillis(0)
      })
    )
  })
})
