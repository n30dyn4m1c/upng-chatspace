import { identityOf } from '../utils/identity'

/**
 * The visual mark for a handle: a glyph in the handle's own hue.
 *
 * Both are derived from the handle string, so they need no storage and rotate
 * automatically when the handle does.
 */
export default function Sigil({ handle, large = false }: { handle: string; large?: boolean }) {
  const { hue, sigil } = identityOf(handle)

  return (
    <span
      className={large ? 'sigil sigil--lg' : 'sigil'}
      style={{ ['--hue' as string]: hue }}
      aria-hidden="true"
    >
      {sigil}
    </span>
  )
}
