/**
 * Pseudonymous handles: `Adjective_Animal_NN`.
 *
 * The pool is small on purpose (easy to read aloud in a lecture hall), so two
 * people can draw the same handle. The `handles` mapping and its rules guard
 * catch that; callers just draw again.
 */
export const ADJECTIVES = [
  'Silent',
  'Swift',
  'Ghost',
  'Feral',
  'Lone',
  'Dark',
  'Wild',
  'Hidden',
  'Quiet',
  'Bright',
  'Neon',
  'Static',
  'Rogue',
  'Echo',
  'Midnight',
  'Electric',
  'Solar',
  'Shadow'
]
export const ANIMALS = [
  'Kapul',
  'Muruk',
  'Magani',
  'Pisin',
  'Torosel',
  'Rokrok',
  'Kindam',
  'Pukpuk',
  'Sinek',
  'Kumul',
  'Guria',
  'Taragau'
]

/** Shape every handle must have. Firestore rules check the same pattern. */
export const HANDLE_PATTERN = /^[A-Za-z]+_[A-Za-z]+_[0-9]{2}$/

/** Draw a fresh handle. `random` is injectable so tests can make it deterministic. */
export function generateHandle(random: () => number = Math.random): string {
  const adj = ADJECTIVES[Math.floor(random() * ADJECTIVES.length)]
  const animal = ANIMALS[Math.floor(random() * ANIMALS.length)]
  const num = Math.floor(random() * 90) + 10
  return `${adj}_${animal}_${num}`
}
