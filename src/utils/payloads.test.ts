import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import {
  HANDLE_MAPPING_TTL_MS,
  MESSAGE_TTL_MS,
  POLL_TTL_MS,
  handleMappingPayload,
  messagePayload,
  newProfilePayload,
  pollPayload,
  rateStamp,
  reportPayload,
  suggestionPayload
} from './payloads'

const NOW = 1_800_000_000_000
const H = 'Silent_Kapul_42'

/** Every string anywhere in a payload, to look for identifiers. */
function strings(value: unknown): string[] {
  return JSON.stringify(value).match(/"[^"]*"/g) ?? []
}

describe('payload builders', () => {
  it('a message has exactly the five fields the rules accept, and no uid', () => {
    const m = messagePayload(H, 'hello', NOW)
    expect(Object.keys(m).sort()).toEqual(['expiresAt', 'handle', 'text', 'timestamp', 'type'])
    expect(m).not.toHaveProperty('uid')
    expect(m.type).toBe('user')
    expect(m.expiresAt).toEqual(Timestamp.fromMillis(NOW + MESSAGE_TTL_MS))
  })

  it('a poll starts at zero with no voters and no creator uid', () => {
    const p = pollPayload(H, 'Q?', NOW)
    expect(Object.keys(p).sort()).toEqual(
      [
        'createdAt',
        'creatorHandle',
        'expiresAt',
        'noVotes',
        'question',
        'voters',
        'yesVotes'
      ].sort()
    )
    expect(p).toMatchObject({ yesVotes: 0, noVotes: 0, voters: [], creatorHandle: H })
    expect(p.expiresAt).toEqual(Timestamp.fromMillis(NOW + POLL_TTL_MS))
  })

  it('reports and suggestions are filed by handle with status open', () => {
    expect(Object.keys(reportPayload(H, 'Wild_Muruk_10')).sort()).toEqual(
      ['createdAt', 'reporterHandle', 'status', 'targetHandle'].sort()
    )
    expect(reportPayload(H, 'Wild_Muruk_10')).toMatchObject({ status: 'open' })
    expect(Object.keys(suggestionPayload(H, 'idea')).sort()).toEqual(
      ['createdAt', 'status', 'submitterHandle', 'text'].sort()
    )
  })

  it('public payloads never contain the uid or email they were built around', () => {
    const uid = 'UID-abc123'
    const email = 'someone@student.upng.ac.pg'
    for (const payload of [
      messagePayload(H, 'hi', NOW),
      pollPayload(H, 'Q?', NOW),
      reportPayload(H, 'Wild_Muruk_10'),
      suggestionPayload(H, 'idea')
    ]) {
      const all = strings(payload).join(' ')
      expect(all).not.toContain(uid)
      expect(all).not.toContain(email)
      expect(all).not.toContain('uid')
    }
  })

  it('the rate stamp names the doc it guards', () => {
    expect(Object.keys(rateStamp('lastPost', 'm1')).sort()).toEqual(['lastPostAt', 'lastPostId'])
    expect(rateStamp('lastPoll', 'p1')).toMatchObject({ lastPollId: 'p1' })
  })

  it('a handle mapping lasts 7 days, inside the 1–8 day window the rules allow', () => {
    const m = handleMappingPayload('u1', NOW)
    expect(m.uid).toBe('u1')
    expect(m.expiresAt).toEqual(Timestamp.fromMillis(NOW + HANDLE_MAPPING_TTL_MS))
    expect(HANDLE_MAPPING_TTL_MS).toBeGreaterThan(24 * 3600_000)
    expect(HANDLE_MAPPING_TTL_MS).toBeLessThanOrEqual(8 * 24 * 3600_000)
  })

  it('a new profile starts unbanned', () => {
    expect(newProfilePayload('a@upng.ac.pg')).toMatchObject({
      email: 'a@upng.ac.pg',
      banned: false
    })
  })
})
