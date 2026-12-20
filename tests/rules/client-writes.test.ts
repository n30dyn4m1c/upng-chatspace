/**
 * The real client write functions (src/lib/writes.ts) against the real rules.
 * Proves the client and the rules agree on every shape, and that nothing the
 * new client writes to a readable collection contains a uid or an email.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore'
import {
  AlreadyVotedError,
  createPoll,
  createProfile,
  fileReport,
  fileSuggestion,
  postMessage,
  rotateHandle,
  vote
} from '../../src/lib/writes'
import { claimFreshHandle } from '../../src/utils/claimHandle'
import { fs, seed, seedAdmin, seedUser, setupEnv, upng } from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
})
afterAll(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const EMAIL = 'alice@student.upng.ac.pg'

function noIdentifiers(data: unknown) {
  const text = JSON.stringify(data)
  expect(text).not.toContain('alice@')
  expect(text).not.toContain('"alice"')
  expect(text).not.toMatch(/"uid"|Uid"/)
}

describe('client writes', () => {
  it('first login, send, poll, vote, report and suggest all pass the rules', async () => {
    const db = fs(upng(env, 'alice'))
    const handle = await claimFreshHandle((h) => createProfile(db, 'alice', EMAIL, h))

    await postMessage(db, 'alice', handle, 'hello campus')
    await createPoll(db, 'alice', handle, 'Library open late?')
    const pollId = (await getDocs(collection(db, 'polls'))).docs[0].id
    await vote(db, 'alice', pollId, 'yes')
    await fileReport(db, handle, 'Wild_Muruk_10')
    await fileSuggestion(db, handle, 'More outlets')

    // A second vote is caught by the client before the rules see it
    await expect(vote(db, 'alice', pollId, 'no')).rejects.toBeInstanceOf(AlreadyVotedError)

    const messages = await getDocs(collection(db, 'messages'))
    expect(messages.size).toBe(1)
    for (const d of messages.docs) noIdentifiers(d.data())
    const poll = await getDoc(doc(db, 'polls', pollId))
    expect(poll.data()).toMatchObject({ yesVotes: 1, noVotes: 0 })
    noIdentifiers(poll.data())

    // Reports/suggestions are admin-only, so read them as an admin
    await seedAdmin(env, 'boss')
    const admin = fs(upng(env, 'boss'))
    for (const c of ['reports', 'suggestions']) {
      const snap = await getDocs(collection(admin, c))
      expect(snap.size).toBe(1)
      snap.forEach((d) => noIdentifiers(d.data()))
    }
  })

  it('a second send inside the cooldown is refused by the server', async () => {
    const db = fs(upng(env, 'alice'))
    const handle = await claimFreshHandle((h) => createProfile(db, 'alice', EMAIL, h))
    await postMessage(db, 'alice', handle, 'one')
    await assertFails(postMessage(db, 'alice', handle, 'two'))
  })

  it('re-login rotates to a new handle, retrying past a collision', async () => {
    await seedUser(env, 'alice', { handle: 'Silent_Kapul_42' })
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    const db = fs(upng(env, 'alice'))
    const draws = ['Silent_Kapul_42', 'Wild_Muruk_10', 'Swift_Pisin_31']
    const handle = await claimFreshHandle((h) => rotateHandle(db, 'alice', h), {
      avoid: 'Silent_Kapul_42',
      draw: () => draws.shift()!
    })
    expect(handle).toBe('Swift_Pisin_31')
    await postMessage(db, 'alice', handle, 'new me')
  })

  it('an old-shape profile gets a mapping on its first rotation and can then post', async () => {
    await seedUser(env, 'alice', { oldShape: true })
    const db = fs(upng(env, 'alice'))
    await assertFails(postMessage(db, 'alice', 'Silent_Kapul_42', 'before'))
    const handle = await claimFreshHandle((h) => rotateHandle(db, 'alice', h), {
      avoid: 'Silent_Kapul_42'
    })
    await postMessage(db, 'alice', handle, 'after')
  })

  it('once banned, the next send is refused', async () => {
    const db = fs(upng(env, 'alice'))
    const handle = await claimFreshHandle((h) => createProfile(db, 'alice', EMAIL, h))
    await seed(env, (admin) => updateDoc(doc(admin, 'users', 'alice'), { banned: true }))
    await assertFails(postMessage(db, 'alice', handle, 'still here?'))
  })
})
