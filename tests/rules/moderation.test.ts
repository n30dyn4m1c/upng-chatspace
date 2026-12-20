/**
 * Reports and suggestions: any UPNG user can file one under their own handle;
 * only admins can read and triage them (problem 10). Neither stores a uid.
 */
import { afterAll, beforeAll, beforeEach, describe } from 'vitest'
import { it } from './pending'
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
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore'
import { ago, fs, MIN, outsider, seed, seedAdmin, seedUser, setupEnv, upng } from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
})
afterAll(() => env.cleanup())
beforeEach(() => env.clearFirestore())

const H = 'Silent_Kapul_42'
const alice = () => fs(upng(env, 'alice'))
const boss = () => fs(upng(env, 'boss'))

const report = (extra: Record<string, unknown> = {}) => ({
  targetHandle: 'Wild_Muruk_10',
  reporterHandle: H,
  status: 'open',
  createdAt: serverTimestamp(),
  ...extra
})

const suggestion = (extra: Record<string, unknown> = {}) => ({
  text: 'More power outlets in the library',
  submitterHandle: H,
  status: 'open',
  createdAt: serverTimestamp(),
  ...extra
})

for (const [name, make] of [
  ['reports', report],
  ['suggestions', suggestion]
] as const) {
  describe(name, () => {
    it(`[P10 allow] a UPNG user can file one under their own handle`, async () => {
      await seedUser(env, 'alice')
      await assertSucceeds(addDoc(collection(alice(), name), make()))
    })

    const bad: [string, Record<string, unknown>][] = [
      ['a uid', name === 'reports' ? { reporterUid: 'alice' } : { submitterUid: 'alice' }],
      [
        'a spoofed handle',
        name === 'reports' ? { reporterHandle: 'X_Y_10' } : { submitterHandle: 'X_Y_10' }
      ],
      ['a pre-resolved status', { status: 'resolved' }],
      ['a client-chosen createdAt', { createdAt: ago(MIN) }],
      ['an unknown field', { extra: 1 }]
    ]
    for (const [label, patch] of bad) {
      it(`[P10 deny] rejects ${label}`, async () => {
        await seedUser(env, 'alice')
        await assertFails(addDoc(collection(alice(), name), make(patch)))
      })
    }

    it(`[P4 deny] a banned user can't file one`, async () => {
      await seedUser(env, 'alice', { banned: true })
      await assertFails(addDoc(collection(alice(), name), make()))
    })

    it(`[P3 deny] a non-UPNG account can't file one`, async () => {
      await assertFails(addDoc(collection(fs(outsider(env)), name), make()))
    })

    it(`[P10 deny] a normal user can't read, resolve or delete them`, async () => {
      await seedUser(env, 'alice')
      await seed(env, (db) => setDoc(doc(db, name, 'r1'), { ...make(), createdAt: ago(MIN) }))
      await assertFails(getDoc(doc(alice(), name, 'r1')))
      await assertFails(getDocs(collection(alice(), name)))
      await assertFails(updateDoc(doc(alice(), name, 'r1'), { status: 'resolved' }))
      await assertFails(deleteDoc(doc(alice(), name, 'r1')))
    })

    it(`[P10 allow] an admin can list open ones, resolve and delete`, async () => {
      await seedAdmin(env, 'boss')
      await seed(env, (db) => setDoc(doc(db, name, 'r1'), { ...make(), createdAt: ago(MIN) }))
      await assertSucceeds(getDocs(query(collection(boss(), name), where('status', '==', 'open'))))
      await assertSucceeds(updateDoc(doc(boss(), name, 'r1'), { status: 'resolved' }))
      await assertSucceeds(updateDoc(doc(boss(), name, 'r1'), { status: 'open' }))
      await assertSucceeds(deleteDoc(doc(boss(), name, 'r1')))
    })

    it(`[P10 deny] an admin can only change status, to a known value`, async () => {
      await seedAdmin(env, 'boss')
      await seed(env, (db) => setDoc(doc(db, name, 'r1'), { ...make(), createdAt: ago(MIN) }))
      await assertFails(updateDoc(doc(boss(), name, 'r1'), { status: 'deleted' }))
      await assertFails(updateDoc(doc(boss(), name, 'r1'), { createdAt: ago(MIN) }))
    })
  })
}
