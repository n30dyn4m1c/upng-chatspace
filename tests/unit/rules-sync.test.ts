/**
 * firestore.rules checks handles against the generator's word lists. If a
 * word is added to src/utils/handle.ts but not to the rules, every user who
 * draws it would be locked out of posting, so keep the two in step.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ADJECTIVES, ANIMALS, generateHandle } from '../../src/utils/handle'

const rules = readFileSync('firestore.rules', 'utf8')
const pattern = rules.match(/handle\.matches\('([^']+)'\)/)?.[1]

describe('firestore.rules handle pattern', () => {
  it('exists', () => {
    expect(pattern).toBeTruthy()
  })

  it('lists exactly the generator words', () => {
    const [, adj, animal] = pattern!.match(/^\^\(([^)]+)\)_\(([^)]+)\)/) ?? []
    expect(adj.split('|').sort()).toEqual([...ADJECTIVES].sort())
    expect(animal.split('|').sort()).toEqual([...ANIMALS].sort())
  })

  it('accepts every generated handle', () => {
    const re = new RegExp(pattern!)
    for (let i = 0; i < 1000; i++) expect(generateHandle()).toMatch(re)
  })
})
