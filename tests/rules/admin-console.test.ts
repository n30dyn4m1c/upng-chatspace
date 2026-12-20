/**
 * The admin console's own data calls (src/lib/admin.ts) under the real rules:
 * they work for an admin and every one is refused for anyone else, so the
 * lazy chunk is useless to a non-admin even if they fetch it by hand.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc } from 'firebase/firestore'
import {
  loadOpenReports,
  loadOpenSuggestions,
  resolveHandle,
  setBanned,
  setStatus
} from '../../src/lib/admin'
import { fileReport, fileSuggestion, postMessage } from '../../src/lib/writes'
import { fs, seedAdmin, seedUser, setupEnv, upng } from './helpers'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await setupEnv()
})
afterAll(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await seedAdmin(env, 'boss')
  await seedUser(env, 'alice', { handle: 'Silent_Kapul_42' })
  await seedUser(env, 'bob', { handle: 'Wild_Muruk_10' })
  const bob = fs(upng(env, 'bob'))
  await fileReport(bob, 'Wild_Muruk_10', 'Silent_Kapul_42')
  await fileSuggestion(bob, 'Wild_Muruk_10', 'More outlets')
})

describe('admin console data', () => {
  it('[P10 allow] an admin sees the report with the real identity, bans, and resolves', async () => {
    const db = fs(upng(env, 'boss'))
    const reports = await loadOpenReports(db)
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({
      targetHandle: 'Silent_Kapul_42',
      reporterHandle: 'Wild_Muruk_10'
    })

    const who = await resolveHandle(db, reports[0].targetHandle)
    expect(who).toMatchObject({
      uid: 'alice',
      email: 'alice@student.upng.ac.pg',
      banned: false,
      stale: false
    })

    await setBanned(db, 'alice', true)
    expect((await resolveHandle(db, 'Silent_Kapul_42'))?.banned).toBe(true)
    // The banned user's next send is refused
    await assertFails(
      postMessage(fs(upng(env, 'alice')), 'alice', 'Silent_Kapul_42', 'still here?')
    )

    await setBanned(db, 'alice', false)
    await setStatus(db, 'reports', reports[0].id, 'resolved')
    expect(await loadOpenReports(db)).toHaveLength(0)

    const suggestions = await loadOpenSuggestions(db)
    expect(suggestions).toHaveLength(1)
    await setStatus(db, 'suggestions', suggestions[0].id, 'resolved')
    expect(await loadOpenSuggestions(db)).toHaveLength(0)
  })

  it('[P10 deny] a non-admin gets nothing from any admin call', async () => {
    const db = fs(upng(env, 'bob'))
    await assertFails(loadOpenReports(db))
    await assertFails(loadOpenSuggestions(db))
    await assertFails(resolveHandle(db, 'Silent_Kapul_42'))
    await assertFails(getDoc(doc(db, 'users', 'alice')))
    await assertFails(setBanned(db, 'alice', true))
    const adminReports = await loadOpenReports(fs(upng(env, 'boss')))
    await assertFails(setStatus(db, 'reports', adminReports[0].id, 'resolved'))
  })
})
