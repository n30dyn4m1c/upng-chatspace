import { describe, expect, it } from 'vitest'
import { ADJECTIVES, ANIMALS, HANDLE_PATTERN, generateHandle } from './handle'

describe('generateHandle', () => {
  it('produces Adjective_Animal_NN from the word lists', () => {
    for (let i = 0; i < 500; i++) {
      const h = generateHandle()
      expect(h).toMatch(HANDLE_PATTERN)
      const [adj, animal, num] = h.split('_')
      expect(ADJECTIVES).toContain(adj)
      expect(ANIMALS).toContain(animal)
      expect(Number(num)).toBeGreaterThanOrEqual(10)
      expect(Number(num)).toBeLessThanOrEqual(99)
    }
  })

  it('covers the extremes of the random range', () => {
    expect(generateHandle(() => 0)).toBe(`${ADJECTIVES[0]}_${ANIMALS[0]}_10`)
    expect(generateHandle(() => 0.999999)).toBe(
      `${ADJECTIVES[ADJECTIVES.length - 1]}_${ANIMALS[ANIMALS.length - 1]}_99`
    )
  })

  it('every word fits the handle pattern', () => {
    for (const a of ADJECTIVES)
      for (const b of ANIMALS) expect(`${a}_${b}_10`).toMatch(HANDLE_PATTERN)
  })
})
