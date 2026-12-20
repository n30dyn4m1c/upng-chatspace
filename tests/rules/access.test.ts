/**
 * Problem 3: the UPNG-only promise is enforced by the server, for every
 * collection, for reads and writes alike.
 */
import { afterAll, beforeAll, beforeEach, describe } from 'vitest'
import { it } from './pending'
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, limit, query, setDoc } from 'firebase/firestore'
import {
  anon,
  fs,
  lookalike,
  messageData,
  newUserData,
  outsider,
  pollData,
  seedUser,
  sendBatch,
  unverified,
  upng
} from './helpers'
import { setupEnv } from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
})
afterAll(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const COLLECTIONS = ['users', 'messages', 'polls', 'reports', 'suggestions', 'handles', 'admins']

describe('[P3] only verified UPNG accounts get in', () => {
  it('[P3 allow] a verified UPNG account can read the feed and polls', async () => {
    const db = fs(upng(env, 'alice'))
    await assertSucceeds(getDocs(query(collection(db, 'messages'), limit(50))))
    await assertSucceeds(getDocs(query(collection(db, 'polls'), limit(1))))
  })

  it('[P3 allow] subdomains such as staff.upng.ac.pg count, in any letter case', async () => {
    const staff = env.authenticatedContext('staff1', {
      email: 'Someone@Staff.UPNG.ac.pg',
      email_verified: true
    })
    await assertSucceeds(getDocs(query(collection(fs(staff), 'messages'), limit(1))))
  })

  for (const [label, make] of [
    ['a non-UPNG account', (e: RulesTestEnvironment) => outsider(e)],
    ['an unverified UPNG address', (e: RulesTestEnvironment) => unverified(e)],
    ['a look-alike domain', (e: RulesTestEnvironment) => lookalike(e)],
    ['a signed-out visitor', (e: RulesTestEnvironment) => anon(e)]
  ] as const) {
    it(`[P3 deny] ${label} can't list any collection`, async () => {
      const db = fs(make(env))
      for (const c of COLLECTIONS) {
        await assertFails(getDocs(query(collection(db, c), limit(1))))
      }
    })
  }

  it("[P3 deny] a non-UPNG account can't post a message, even with a user doc", async () => {
    await seedUser(env, 'outsider')
    const db = fs(outsider(env))
    await assertFails(sendBatch(db, 'outsider', messageData('Silent_Kapul_42')).commit())
  })

  it("[P3 deny] an unverified UPNG address can't post a message", async () => {
    await seedUser(env, 'unverified')
    const db = fs(unverified(env))
    await assertFails(sendBatch(db, 'unverified', messageData('Silent_Kapul_42')).commit())
  })

  it("[P3 deny] a non-UPNG account can't create a profile or a poll", async () => {
    const db = fs(outsider(env))
    await assertFails(
      setDoc(doc(db, 'users', 'outsider'), {
        ...newUserData('outsider'),
        email: 'outsider@gmail.com',
        handle: 'Wild_Muruk_10'
      })
    )
    await assertFails(setDoc(doc(db, 'polls', 'p1'), pollData('Wild_Muruk_10')))
  })

  it("[P3 deny] a non-UPNG account can't read a single message", async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(
      sendBatch(fs(upng(env, 'alice')), 'alice', messageData('Silent_Kapul_42')).commit()
    )
    const snap = await getDocs(collection(fs(upng(env, 'alice')), 'messages'))
    await assertFails(getDoc(doc(fs(outsider(env)), 'messages', snap.docs[0].id)))
  })
})
