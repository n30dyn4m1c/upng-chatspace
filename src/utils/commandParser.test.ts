import { describe, expect, it } from 'vitest'
import { COMMANDS, matchCommands, parseCommand, type CommandResult } from './commandParser'

const ctx = { uid: 'uid-1', handle: 'Silent_Kapul_42', email: 'a@upng.ac.pg' }
const run = (input: string): CommandResult => parseCommand(input, ctx)

describe('matchCommands', () => {
  it('lists every command for a bare slash', () => {
    expect(matchCommands('/')).toEqual(COMMANDS)
  })

  it('filters by prefix, case-insensitively', () => {
    expect(matchCommands('/P').map((c) => c.name)).toEqual(['/poll'])
    expect(matchCommands('/w').map((c) => c.name)).toEqual(['/whoami'])
  })

  it('returns nothing for an unknown prefix', () => {
    expect(matchCommands('/zzz')).toEqual([])
  })
})

describe('parseCommand', () => {
  it('/help lists every command', () => {
    const r = run('/help')
    expect(r).toMatchObject({ type: 'local', action: 'help' })
    const lines = (r.payload as { lines: string[] }).lines
    for (const c of COMMANDS) expect(lines.some((l) => l.includes(c.name))).toBe(true)
  })

  it('/whoami names the current handle and never the email', () => {
    const r = run('/whoami')
    expect(r).toMatchObject({ type: 'local', action: 'whoami' })
    const text = (r.payload as { lines: string[] }).lines.join('\n')
    expect(text).toContain(ctx.handle)
    expect(text).not.toContain(ctx.email)
  })

  it('command names are case-insensitive and surrounding space is ignored', () => {
    expect(run('  /HELP  ')).toMatchObject({ action: 'help' })
  })

  it('unknown commands report an error', () => {
    expect(run('/nope')).toMatchObject({ type: 'error', action: 'unknown' })
  })

  describe('/report', () => {
    it('strips a leading @ from the handle', () => {
      expect(run('/report @Wild_Muruk_10')).toMatchObject({
        type: 'firestore',
        action: 'report',
        payload: { targetHandle: 'Wild_Muruk_10' }
      })
    })

    it('accepts a handle without @', () => {
      expect(run('/report Wild_Muruk_10')).toMatchObject({
        payload: { targetHandle: 'Wild_Muruk_10' }
      })
    })

    it('needs an argument', () => {
      expect(run('/report')).toMatchObject({ type: 'local', action: 'error' })
    })
  })

  describe('/poll', () => {
    it('takes the quoted question', () => {
      expect(run('/poll "Library open late?"')).toMatchObject({
        type: 'firestore',
        action: 'poll',
        payload: { question: 'Library open late?' }
      })
    })

    it('ignores text outside the quotes', () => {
      expect(run('/poll please "Is it raining?" thanks')).toMatchObject({
        payload: { question: 'Is it raining?' }
      })
    })

    it.each(['/poll', '/poll unquoted', '/poll ""', '/poll "unterminated'])(
      'rejects %j',
      (input) => {
        expect(run(input)).toMatchObject({ type: 'local', action: 'error' })
      }
    )
  })

  describe('/vote', () => {
    it.each([
      ['/vote yes', 'yes'],
      ['/vote NO', 'no'],
      ['/vote Yes', 'yes']
    ])('%s → %s', (input, choice) => {
      expect(run(input)).toMatchObject({ type: 'firestore', action: 'vote', payload: { choice } })
    })

    it.each(['/vote', '/vote maybe', '/vote yes please'])('rejects %j', (input) => {
      expect(run(input)).toMatchObject({ type: 'local', action: 'error' })
    })
  })

  describe('/suggest', () => {
    it('takes the quoted idea', () => {
      expect(run('/suggest "More power outlets"')).toMatchObject({
        type: 'firestore',
        action: 'suggest',
        payload: { text: 'More power outlets' }
      })
    })

    it.each(['/suggest', '/suggest no quotes'])('rejects %j', (input) => {
      expect(run(input)).toMatchObject({ type: 'local', action: 'error' })
    })
  })
})
