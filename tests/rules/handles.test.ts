/**
 * The handle → uid mapping that lets moderators act on a report. It must be
 * admin-only (problem 1) and must stop two people holding one live handle
 * (problem 5).
 */
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'
import {
  ago,
  ahead,
  claimHandle,
  fs,
  HOUR,
  MIN,
  seedAdmin,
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

describe('handles/{handle}', () => {
  it('[P1 allow] an admin can resolve a handle to a uid', async () => {
    await seedUser(env, 'alice')
    await seedAdmin(env, 'boss')
    await assertSucceeds(getDoc(doc(fs(upng(env, 'boss')), 'handles', 'Silent_Kapul_42')))
    await assertSucceeds(getDocs(collection(fs(upng(env, 'boss')), 'handles')))
  })

  it("[P1 deny] a normal user can't resolve a handle, not even their own", async () => {
    await seedUser(env, 'alice')
    await assertFails(getDoc(doc(fs(upng(env, 'alice')), 'handles', 'Silent_Kapul_42')))
    await assertFails(getDocs(collection(fs(upng(env, 'alice')), 'handles')))
  })

  it('[P5 allow] rotating to a free handle succeeds', async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(claimHandle(fs(upng(env, 'alice')), 'alice', 'Swift_Pisin_31'))
  })

  it("[P5 deny] a handle that is live for someone else can't be taken (collision guard)", async () => {
    await seedUser(env, 'alice')
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await assertFails(claimHandle(fs(upng(env, 'bob')), 'bob', 'Silent_Kapul_42'))
  })

  it('[P5 allow] an expired mapping can be taken over', async () => {
    await seedUser(env, 'alice', { mappingExpiresAt: ago(MIN) })
    await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
    await assertSucceeds(claimHandle(fs(upng(env, 'bob')), 'bob', 'Silent_Kapul_42'))
  })

  it('[P5 allow] re-drawing your own live handle is fine', async () => {
    await seedUser(env, 'alice')
    await assertSucceeds(claimHandle(fs(upng(env, 'alice')), 'alice', 'Silent_Kapul_42'))
  })

  it("[P5 deny] you can't map a handle you aren't switching to (no squatting)", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      claimHandle(fs(upng(env, 'alice')), 'alice', 'Swift_Pisin_31', { skipUser: true })
    )
  })

  it("[P5 deny] you can't map a handle to another uid", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      setDoc(doc(fs(upng(env, 'alice')), 'handles', 'Swift_Pisin_31'), {
        uid: 'bob',
        createdAt: new Date(),
        expiresAt: ahead(24 * HOUR)
      })
    )
  })

  it("[P5 deny] a mapping can't be made to live for months", async () => {
    await seedUser(env, 'alice')
    await assertFails(
      claimHandle(fs(upng(env, 'alice')), 'alice', 'Swift_Pisin_31', {
        expiresAt: ahead(90 * 24 * HOUR)
      })
    )
  })

  it('[P5 deny] a mapping must outlive the messages posted under it (>= 1 day)', async () => {
    await seedUser(env, 'alice')
    await assertFails(
      claimHandle(fs(upng(env, 'alice')), 'alice', 'Swift_Pisin_31', { expiresAt: ahead(HOUR) })
    )
  })

  it("[P4 deny] a banned user can't rotate to a new identity", async () => {
    await seedUser(env, 'alice', { banned: true })
    await assertFails(claimHandle(fs(upng(env, 'alice')), 'alice', 'Swift_Pisin_31'))
  })

  it("[P1 deny] a normal user can't delete a mapping; an admin can", async () => {
    await seedUser(env, 'alice')
    await seedAdmin(env, 'boss')
    await assertFails(deleteDoc(doc(fs(upng(env, 'alice')), 'handles', 'Silent_Kapul_42')))
    await assertSucceeds(deleteDoc(doc(fs(upng(env, 'boss')), 'handles', 'Silent_Kapul_42')))
  })
})

describe('admins/{uid}', () => {
  it('[P10 allow] a user can check whether they are an admin', async () => {
    await seedAdmin(env, 'boss')
    await seedUser(env, 'alice')
    await assertSucceeds(getDoc(doc(fs(upng(env, 'boss')), 'admins', 'boss')))
    await assertSucceeds(getDoc(doc(fs(upng(env, 'alice')), 'admins', 'alice')))
  })

  it("[P10 deny] nobody can list admins or read someone else's admin doc", async () => {
    await seedAdmin(env, 'boss')
    await seedUser(env, 'alice')
    await assertFails(getDoc(doc(fs(upng(env, 'alice')), 'admins', 'boss')))
    await assertFails(getDocs(collection(fs(upng(env, 'alice')), 'admins')))
  })

  it("[P10 deny] clients can't grant admin, not even admins", async () => {
    await seedAdmin(env, 'boss')
    await seedUser(env, 'alice')
    await assertFails(setDoc(doc(fs(upng(env, 'alice')), 'admins', 'alice'), {}))
    await assertFails(setDoc(doc(fs(upng(env, 'boss')), 'admins', 'alice'), {}))
    await assertFails(deleteDoc(doc(fs(upng(env, 'boss')), 'admins', 'boss')))
  })
})
