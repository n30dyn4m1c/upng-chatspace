/**
 * Visual identity for pseudonymous handles.
 *
 * A handle is the only thing anyone in the channel knows about you, so it has
 * to be instantly recognisable across a fast-moving feed — but it must stay
 * completely non-identifying. Both properties come free from deriving the
 * visuals from the handle string itself: the same handle always looks the
 * same, on every device, with zero storage and zero extra reads. When the
 * handle rotates at the next login, the colour and sigil rotate with it.
 */

/** FNV-1a — small, fast, and well spread for short ASCII strings. */
function hash(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * Hue for a handle, in degrees.
 *
 * Restricted to 120°–300° (green → cyan → blue → violet). Warm hues are
 * reserved: amber belongs to polls and red to warnings, so a handle can never
 * be mistaken for an alert. Handles are then spread across the cool arc so
 * two people on screen at once are very unlikely to share a colour.
 */
export function hueFor(handle: string): number {
  return 120 + (hash(handle) % 181)
}

/**
 * Sigil glyph for a handle — a tiny geometric mark that gives each speaker a
 * shape as well as a colour, so the feed stays readable for colour-blind users
 * and in bright sunlight on a phone.
 */
const SIGILS = [
  '◆', '▲', '●', '■', '◉', '◈', '⬢', '★',
  '▼', '◐', '⬟', '✦', '⬣', '◇', '▰', '⏣'
]

export function sigilFor(handle: string): string {
  return SIGILS[hash(handle + '~s') % SIGILS.length]
}

/** Both at once — the common case. */
export function identityOf(handle: string) {
  return { hue: hueFor(handle), sigil: sigilFor(handle) }
}
