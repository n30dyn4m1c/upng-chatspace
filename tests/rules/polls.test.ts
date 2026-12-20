/**
 * Problem 7: polls start clean, can't be stuffed or tampered with, and keep
 * voters unlinkable across polls. Poll creation is rate-limited (problem 8).
 */
import { afterAll, beforeAll, beforeEach, describe, expect } from 'vitest'
import { it } from './pending'
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import {
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  increment,
  setDoc,
  updateDoc,
  type Firestore
} from 'firebase/firestore'
import { voterToken } from '../../src/utils/voterToken'
import {
  ago,
  ahead,
  fs,
  HOUR,
  MIN,
  outsider,
  pollBatch,
  pollData,
  seed,
  seedUser,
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
const bob = () => fs(upng(env, 'bob'))

/** A live poll with no votes, created by a third party. */
async function seedPoll(id = 'p1', extra: Record<string, unknown> = {}) {
  await seed(env, (db) =>
    setDoc(doc(db, 'polls', id), {
      question: 'Library open late?',
      creatorHandle: 'Quiet_Guria_77',
      yesVotes: 0,
      noVotes: 0,
      voters: [],
      createdAt: ago(MIN),
      expiresAt: ahead(23 * HOUR),
      ...extra
    })
  )
}

async function vote(db: Firestore, uid: string, choice: 'yes' | 'no', pollId = 'p1') {
  return updateDoc(doc(db, 'polls', pollId), {
    [choice === 'yes' ? 'yesVotes' : 'noVotes']: increment(1),
    voters: arrayUnion(await voterToken(uid, pollId))
  })
}

describe('[P7] creating a poll', () => {
  it('[P7 allow] a clean poll, batched with the poll stamp, is accepted', async () => {
    await seedUser(env, 'alice')
    const { ref, commit } = pollBatch(alice(), 'alice', pollData(H))
    await assertSucceeds(commit())
    expect((await getDoc(ref)).data()).not.toHaveProperty('creatorUid')
  })

  const bad: [string, Record<string, unknown>][] = [
    ['pre-loaded yes votes', { yesVotes: 50 }],
    ['pre-loaded no votes', { noVotes: 3 }],
    ['a pre-filled voters list', { voters: ['x'] }],
    ['an expiry beyond 25 hours', { expiresAt: ahead(26 * HOUR) }],
    ['an expiry in the past', { expiresAt: ago(MIN) }],
    ['a client-chosen createdAt', { createdAt: ago(HOUR) }],
    ["the creator's uid (linkable)", { creatorUid: 'alice' }],
    ['an unknown field', { pinned: true }],
    ['an empty question', { question: '' }],
    ['an over-long question', { question: 'q'.repeat(141) }],
    ["someone else's handle", { creatorHandle: 'Wild_Muruk_10' }]
  ]
  for (const [label, patch] of bad) {
    it(`[P7 deny] rejects ${label}`, async () => {
      await seedUser(env, 'alice')
      await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
      await assertFails(pollBatch(alice(), 'alice', pollData(H, patch)).commit())
    })
  }

  it('[P8 deny] a poll without the poll stamp is rejected', async () => {
    await seedUser(env, 'alice')
    await assertFails(pollBatch(alice(), 'alice', pollData(H), { skipStamp: true }).commit())
  })

  it('[P8 deny] a second poll within 5 minutes is rejected', async () => {
    await seedUser(env, 'alice', { lastPollAt: ago(4 * MIN) })
    await assertFails(pollBatch(alice(), 'alice', pollData(H)).commit())
  })

  it('[P8 allow] a poll more than 5 minutes after the last is accepted', async () => {
    await seedUser(env, 'alice', { lastPollAt: ago(6 * MIN) })
    await assertSucceeds(pollBatch(alice(), 'alice', pollData(H)).commit())
  })

  it("[P4 deny] a banned user can't create a poll", async () => {
    await seedUser(env, 'alice', { banned: true })
    await assertFails(pollBatch(alice(), 'alice', pollData(H)).commit())
  })
})

describe('[P7] voting', () => {
  it('[P7 allow] a yes vote adds 1 and the caller’s own per-poll token', async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await seedPoll()
    await assertSucceeds(vote(bob(), 'bob', 'yes'))
    const data = (await getDoc(doc(bob(), 'polls', 'p1'))).data()
    expect(data).toMatchObject({ yesVotes: 1, noVotes: 0 })
    expect(data?.voters).toEqual([await voterToken('bob', 'p1')])
    expect(data?.voters).not.toContain('bob')
  })

  it('[P7 allow] a no vote works too, after other votes', async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await seedPoll('p1', { yesVotes: 2, noVotes: 1, voters: ['t1', 't2', 't3'] })
    await assertSucceeds(vote(bob(), 'bob', 'no'))
  })

  it('[P7 allow] the same person gets a different token on each poll', async () => {
    expect(await voterToken('bob', 'p1')).not.toBe(await voterToken('bob', 'p2'))
  })

  it("[P7 deny] you can't vote twice", async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await seedPoll()
    await assertSucceeds(vote(bob(), 'bob', 'yes'))
    await assertFails(vote(bob(), 'bob', 'no'))
  })

  const tamper: [string, (token: string) => Record<string, unknown>][] = [
    ['+2 on one counter', (t) => ({ yesVotes: 2, voters: [t] })],
    ['+1 on both counters', (t) => ({ yesVotes: 1, noVotes: 1, voters: [t] })],
    ['a counter bump with no voter', () => ({ yesVotes: 1 })],
    ['a voter with no counter bump', (t) => ({ voters: [t] })],
    ['a made-up voter token', () => ({ yesVotes: 1, voters: ['not-my-token'] })],
    ['a raw uid as the voter token', () => ({ yesVotes: 1, voters: ['bob'] })],
    ['two tokens at once', (t) => ({ yesVotes: 1, voters: [t, 'extra'] })],
    ['a negative vote on the other side', (t) => ({ yesVotes: 1, noVotes: -1, voters: [t] })],
    ['editing the question', (t) => ({ yesVotes: 1, voters: [t], question: 'Changed?' })],
    ['extending the expiry', (t) => ({ yesVotes: 1, voters: [t], expiresAt: ahead(99 * HOUR) })]
  ]
  for (const [label, patch] of tamper) {
    it(`[P7 deny] rejects ${label}`, async () => {
      await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
      await seedPoll()
      await assertFails(updateDoc(doc(bob(), 'polls', 'p1'), patch(await voterToken('bob', 'p1'))))
    })
  }

  it("[P7 deny] you can't wipe earlier voters", async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await seedPoll('p1', { yesVotes: 1, voters: ['someone'] })
    await assertFails(
      updateDoc(doc(bob(), 'polls', 'p1'), {
        noVotes: 1,
        voters: [await voterToken('bob', 'p1')]
      })
    )
  })

  it("[P7 deny] you can't vote on an expired poll", async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await seedPoll('p1', { expiresAt: ago(MIN) })
    await assertFails(vote(bob(), 'bob', 'yes'))
  })

  it("[P4 deny] a banned user can't vote", async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10', banned: true })
    await seedPoll()
    await assertFails(vote(bob(), 'bob', 'yes'))
  })

  it("[P3 deny] a non-UPNG account can't vote", async () => {
    await seedPoll()
    await assertFails(vote(fs(outsider(env)), 'outsider', 'yes'))
  })

  it("[P7 deny] polls can't be deleted by clients", async () => {
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await seedPoll()
    await assertFails(deleteDoc(doc(bob(), 'polls', 'p1')))
  })
})
