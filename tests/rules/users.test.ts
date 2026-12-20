/**
 * Problems 1 and 9: profiles are private, and their owner can't rewrite the
 * fields that identify or restrict them.
 */
import { afterAll, beforeAll, beforeEach, describe } from 'vitest'
import { it } from './pending'
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc
} from 'firebase/firestore'
import { claimHandle, fs, newUserData, seedAdmin, seedUser, setupEnv, upng } from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
})
afterAll(() => env.cleanup())
beforeEach(() => env.clearFirestore())

describe('[P1] users/{uid} is private', () => {
  it('[P1 allow] the owner can read their own profile', async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(getDoc(doc(fs(upng(env, 'alice')), 'users', 'alice')))
  })

  it('[P1 allow] an admin can read any profile', async () => {
    await seedUser(env, 'alice')
    await seedAdmin(env, 'boss')
    await assertSucceeds(getDoc(doc(fs(upng(env, 'boss')), 'users', 'alice')))
    await assertSucceeds(getDocs(collection(fs(upng(env, 'boss')), 'users')))
  })

  it("[P1 deny] another user can't read someone's profile (email + handle)", async () => {
    await seedUser(env, 'alice')
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await assertFails(getDoc(doc(fs(upng(env, 'bob')), 'users', 'alice')))
  })

  it("[P1 deny] a non-admin can't list profiles", async () => {
    await seedUser(env, 'alice')
    await assertFails(getDocs(collection(fs(upng(env, 'alice')), 'users')))
  })
})

describe('profile creation', () => {
  it('[new-schema allow] first login creates the profile and its handle mapping together', async () => {
    const db = fs(upng(env, 'alice'))
    await assertSucceeds(
      claimHandle(db, 'alice', 'Silent_Kapul_42', { create: newUserData('alice') })
    )
  })

  it("[P9 deny] a new profile can't claim someone else's email", async () => {
    const db = fs(upng(env, 'alice'))
    await assertFails(
      claimHandle(db, 'alice', 'Silent_Kapul_42', {
        create: newUserData('alice', { email: 'someone.else@upng.ac.pg' })
      })
    )
  })

  it("[P9 deny] a new profile can't backdate createdAt", async () => {
    const db = fs(upng(env, 'alice'))
    await assertFails(
      claimHandle(db, 'alice', 'Silent_Kapul_42', {
        create: newUserData('alice', { createdAt: Timestamp.fromMillis(0) })
      })
    )
  })

  it('[P9 deny] a new profile must start with banned=false', async () => {
    const db = fs(upng(env, 'alice'))
    await assertFails(
      claimHandle(db, 'alice', 'Silent_Kapul_42', {
        create: newUserData('alice', { banned: 'no' })
      })
    )
  })

  it("[new-schema deny] a profile can't be created without its handle mapping", async () => {
    const db = fs(upng(env, 'alice'))
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), { ...newUserData('alice'), handle: 'Silent_Kapul_42' })
    )
  })

  it("[new-schema deny] a profile can't carry unknown fields", async () => {
    const db = fs(upng(env, 'alice'))
    await assertFails(
      claimHandle(db, 'alice', 'Silent_Kapul_42', {
        create: newUserData('alice', { role: 'admin' })
      })
    )
  })

  it("[P5 deny] a handle outside the word lists can't be claimed", async () => {
    const db = fs(upng(env, 'alice'))
    await assertFails(
      claimHandle(db, 'alice', 'System_Notice_00', { create: newUserData('alice') })
    )
  })

  it('[new-schema deny] nobody can create a profile for another uid', async () => {
    const db = fs(upng(env, 'alice'))
    await assertFails(
      setDoc(doc(db, 'users', 'bob'), { ...newUserData('bob'), handle: 'Wild_Muruk_10' })
    )
  })
})

describe('[P9] the owner can only touch presence and identity fields', () => {
  it('[P9 allow] the owner can stamp lastSeen', async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(
      updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), { lastSeen: serverTimestamp() })
    )
  })

  it('[P9 allow] an old-shape profile (pre-update) can still be updated by its owner', async () => {
    await seedUser(env, 'alice', { oldShape: true })
    await assertSucceeds(
      updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), { lastSeen: serverTimestamp() })
    )
  })

  it('[P9 allow] an old-shape profile can rotate to a mapped handle', async () => {
    await seedUser(env, 'alice', { oldShape: true })
    await assertSucceeds(claimHandle(fs(upng(env, 'alice')), 'alice', 'Swift_Pisin_31'))
  })

  it("[P9 deny] the owner can't rewrite their email", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), { email: 'x@upng.ac.pg' })
    )
  })

  it("[P9 deny] the owner can't rewrite createdAt", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), {
        createdAt: Timestamp.fromMillis(0)
      })
    )
  })

  it("[P9 deny] the owner can't lift their own ban", async () => {
    await seedUser(env, 'alice', { banned: true })
    await assertFails(updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), { banned: false }))
  })

  it("[P9 deny] the owner can't add arbitrary fields", async () => {
    await seedUser(env, 'alice')
    await assertFails(updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), { role: 'admin' }))
  })

  it("[P9 deny] the owner can't set lastPostAt into the past to dodge the rate limit", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), {
        lastPostAt: Timestamp.fromMillis(0)
      })
    )
  })

  it("[P9 deny] the owner can't switch to a handle without a mapping", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      updateDoc(doc(fs(upng(env, 'alice')), 'users', 'alice'), { handle: 'Swift_Pisin_31' })
    )
  })

  it('[P9 deny] nobody can delete a profile', async () => {
    await seedUser(env, 'alice')
    await assertFails(deleteDoc(doc(fs(upng(env, 'alice')), 'users', 'alice')))
  })
})

describe('admin powers on profiles', () => {
  it('[P10 allow] an admin can ban and unban', async () => {
    await seedUser(env, 'alice')
    await seedAdmin(env, 'boss')
    const ref = doc(fs(upng(env, 'boss')), 'users', 'alice')
    await assertSucceeds(updateDoc(ref, { banned: true }))
    await assertSucceeds(updateDoc(ref, { banned: false }))
  })

  it("[P10 deny] an admin can't change anything but banned", async () => {
    await seedUser(env, 'alice')
    await seedAdmin(env, 'boss')
    await assertFails(
      updateDoc(doc(fs(upng(env, 'boss')), 'users', 'alice'), { email: 'x@upng.ac.pg' })
    )
  })

  it("[P4 deny] a non-admin can't ban someone else", async () => {
    await seedUser(env, 'alice')
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await assertFails(updateDoc(doc(fs(upng(env, 'bob')), 'users', 'alice'), { banned: true }))
  })
})
