import { describe, expect, it } from 'vitest'
import { hueFor, identityOf, sigilFor } from './identity'

const SAMPLE = Array.from({ length: 500 }, (_, i) => `Handle_${i}_${(i * 7919) % 97}`)

describe('identity', () => {
  it('is deterministic for a handle', () => {
    expect(hueFor('Silent_Kapul_42')).toBe(hueFor('Silent_Kapul_42'))
    expect(sigilFor('Silent_Kapul_42')).toBe(sigilFor('Silent_Kapul_42'))
    expect(identityOf('Silent_Kapul_42')).toEqual({
      hue: hueFor('Silent_Kapul_42'),
      sigil: sigilFor('Silent_Kapul_42')
    })
  })

  it('keeps every hue in the cool 120°–300° arc', () => {
    for (const h of SAMPLE) {
      const hue = hueFor(h)
      expect(Number.isInteger(hue)).toBe(true)
      expect(hue).toBeGreaterThanOrEqual(120)
      expect(hue).toBeLessThanOrEqual(300)
    }
  })

  it('spreads handles across the arc and the sigil set', () => {
    expect(new Set(SAMPLE.map(hueFor)).size).toBeGreaterThan(100)
    expect(new Set(SAMPLE.map(sigilFor)).size).toBe(16)
  })

  it('gives different handles different looks (usually)', () => {
    expect(hueFor('Silent_Kapul_42')).not.toBe(hueFor('Silent_Kapul_43'))
  })

  it('handles the empty string', () => {
    expect(hueFor('')).toBeGreaterThanOrEqual(120)
    expect(typeof sigilFor('')).toBe('string')
  })
})
