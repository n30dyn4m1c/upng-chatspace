/**
 * Definition of done: a signed-in non-admin can't read any doc that contains
 * an email or a uid. The data is built through the real client flows, then
 * every collection is swept as a normal user.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  updateDoc
} from 'firebase/firestore'
import { voterToken } from '../../src/utils/voterToken'
import {
  claimHandle,
  fs,
  messageData,
  newUserData,
  pollBatch,
  pollData,
  seedAdmin,
  sendBatch,
  setupEnv,
  upng
} from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
  await env.clearFirestore()
})
afterAll(() => env.cleanup())

const PEOPLE = [
  { uid: 'alice', handle: 'Silent_Kapul_42' },
  { uid: 'bob', handle: 'Wild_Muruk_10' }
]
const SECRETS = PEOPLE.flatMap((p) => [p.uid, `${p.uid}@student.upng.ac.pg`])

function leaks(value: unknown): string[] {
  const text = JSON.stringify(value)
  return SECRETS.filter((s) => text.includes(`"${s}"`) || text.includes(s + '/'))
}

describe('privacy sweep', () => {
  it('builds a realistic dataset through the client flows', async () => {
    await seedAdmin(env, 'boss')
    for (const p of PEOPLE) {
      const db = fs(upng(env, p.uid))
      await claimHandle(db, p.uid, p.handle, { create: newUserData(p.uid) })
      await sendBatch(db, p.uid, messageData(p.handle)).commit()
      await addDoc(collection(db, 'reports'), {
        targetHandle: 'Wild_Muruk_10',
        reporterHandle: p.handle,
        status: 'open',
        createdAt: serverTimestamp()
      })
      await addDoc(collection(db, 'suggestions'), {
        text: 'idea',
        submitterHandle: p.handle,
        status: 'open',
        createdAt: serverTimestamp()
      })
    }
    const alice = fs(upng(env, 'alice'))
    await pollBatch(alice, 'alice', pollData('Silent_Kapul_42')).commit()
    const polls = await getDocs(collection(alice, 'polls'))
    expect(polls.size).toBe(1)
    const pollId = polls.docs[0].id
    for (const p of PEOPLE) {
      await updateDoc(doc(fs(upng(env, p.uid)), 'polls', pollId), {
        yesVotes: increment(1),
        voters: arrayUnion(await voterToken(p.uid, pollId))
      })
    }
  })

  it('[P1/P2] nothing bob can read contains a uid or an email', async () => {
    const db = fs(upng(env, 'bob'))
    const readable: unknown[] = []
    for (const c of ['users', 'messages', 'polls', 'reports', 'suggestions', 'handles', 'admins']) {
      try {
        const snap = await getDocs(collection(db, c))
        snap.forEach((d) => readable.push({ c, id: d.id, data: d.data() }))
      } catch {
        // Not listable: fine
      }
    }
    // Single-doc reads of other people's private docs
    for (const path of ['users/alice', 'handles/Silent_Kapul_42', 'admins/boss']) {
      try {
        const snap = await getDoc(doc(db, path))
        readable.push({ path, data: snap.data() })
      } catch {
        // Denied: fine
      }
    }
    expect(readable.length).toBeGreaterThan(0)
    expect(leaks(readable)).toEqual([])
  })

  it('the admin, by contrast, can resolve a handle to its email', async () => {
    const db = fs(upng(env, 'boss'))
    const mapping = await getDoc(doc(db, 'handles', 'Wild_Muruk_10'))
    const user = await getDoc(doc(db, 'users', mapping.data()?.uid))
    expect(user.data()?.email).toBe('bob@student.upng.ac.pg')
  })
})
