import { describe, expect, it } from 'vitest'
import { deniedText, isPermissionDenied, networkText, type WriteAction } from './writeErrors'

describe('write error helpers', () => {
  it('recognises a rules rejection', () => {
    expect(isPermissionDenied({ code: 'permission-denied' })).toBe(true)
    expect(isPermissionDenied({ code: 'unavailable' })).toBe(false)
    expect(isPermissionDenied(null)).toBe(false)
    expect(isPermissionDenied(new Error('x'))).toBe(false)
  })

  it('has friendly text for every action', () => {
    const actions: WriteAction[] = ['message', 'poll', 'vote', 'report', 'suggest']
    for (const a of actions) {
      expect(deniedText(a).length).toBeGreaterThan(10)
      expect(networkText(a).length).toBeGreaterThan(10)
    }
    expect(deniedText('message')).toMatch(/too fast/i)
    expect(deniedText('poll')).toMatch(/5 minutes/)
  })
})
