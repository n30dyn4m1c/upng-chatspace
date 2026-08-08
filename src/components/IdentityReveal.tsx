import { useEffect, useRef, useState } from 'react'
import Sigil from './Sigil'

const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'
const SCRAMBLE_MS = 900
const HOLD_MS = 2200

/**
 * The moment you get a new identity.
 *
 * "New login, new identity" is the boldest promise this product makes, and it
 * used to arrive as one grey line in a scrolling log that nobody read. Held
 * for two seconds on entry, with the handle resolving out of noise, it becomes
 * the thing people remember — and it doubles as an explanation of why the name
 * they had yesterday is gone.
 *
 * Dismissable by tap, key, or timeout; skipped entirely under reduced motion
 * preferences, which resolve it instantly rather than animating.
 */
export default function IdentityReveal({
  handle,
  onDone
}: {
  handle: string
  onDone: () => void
}) {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const [text, setText] = useState(reduced ? handle : '')
  const [leaving, setLeaving] = useState(false)
  const doneRef = useRef(false)

  function dismiss() {
    if (doneRef.current) return
    doneRef.current = true
    setLeaving(true)
    setTimeout(onDone, 260)
  }

  // Resolve the handle out of random characters, left to right
  useEffect(() => {
    if (reduced) return
    const start = Date.now()
    const id = setInterval(() => {
      const progress = Math.min(1, (Date.now() - start) / SCRAMBLE_MS)
      const settled = Math.floor(progress * handle.length)
      let out = handle.slice(0, settled)
      for (let i = settled; i < handle.length; i++) {
        out +=
          handle[i] === '_'
            ? '_'
            : SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)]
      }
      setText(out)
      if (progress >= 1) clearInterval(id)
    }, 45)
    return () => clearInterval(id)
  }, [handle, reduced])

  useEffect(() => {
    const id = setTimeout(dismiss, HOLD_MS)
    const onKey = () => dismiss()
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(id)
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      className="reveal"
      data-leaving={leaving}
      onClick={dismiss}
      role="dialog"
      aria-label="Your identity for this session"
    >
      <div className="reveal-card">
        <Sigil handle={handle} large />
        <span className="reveal-kicker">Identity minted</span>
        <span className="reveal-handle">{text}</span>
        <span className="reveal-note">
          This is who you are for this session. Nobody can trace it to you — and
          it is replaced the next time you sign in.
        </span>
      </div>
    </div>
  )
}
