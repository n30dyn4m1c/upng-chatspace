import { useMemo, useRef, useState } from 'react'
import { matchCommands, COMMANDS } from '../utils/commandParser'

interface Props {
  maxChars: number
  /** Milliseconds still to wait before another message may be sent. */
  cooldownMs: number
  onSubmit: (text: string) => void
}

const RING_R = 9
const RING_C = 2 * Math.PI * RING_R

// Short enough to survive a 320px screen without being clipped mid-sentence —
// the countdown in the status rail carries the rest of the promise
const PLACEHOLDER = 'Say it — gone in 30 min'

/**
 * The message box, plus everything that makes it teachable.
 *
 * Three problems with the original input are fixed here: slash commands were
 * invisible unless you already knew about `/help` (there is now a palette on
 * "/"), the character count was a raw number competing with your own text (now
 * a ring that only speaks up near the limit), and a rate-limited send flashed
 * the whole bar red as if you had done something wrong (now a quiet countdown
 * on the send button).
 */
export default function Composer({ maxChars, cooldownMs, onSubmit }: Props) {
  const [value, setValue] = useState('')
  const [selected, setSelected] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const lastSentRef = useRef('')

  // The palette is open while you are still typing the command token itself —
  // once you type a space you are writing arguments and it gets out of the way.
  const token = value.startsWith('/') && !value.includes(' ') ? value : null
  const matches = useMemo(() => (token ? matchCommands(token) : []), [token])
  const paletteOpen = !dismissed && matches.length > 0

  // A new command token resets the palette highlight. Adjusting state while
  // rendering (rather than in an effect) avoids an extra render pass.
  const [prevToken, setPrevToken] = useState(token)
  if (token !== prevToken) {
    setPrevToken(token)
    setSelected(0)
  }

  const trimmed = value.trim()
  const cooling = cooldownMs > 0
  const canSend = trimmed.length > 0 && trimmed.length <= maxChars && !cooling

  const used = value.length / maxChars
  const level = value.length >= maxChars ? 'max' : maxChars - value.length <= 20 ? 'warn' : 'ok'

  function apply(index: number) {
    const spec = matches[index]
    if (!spec) return
    setValue(spec.insert)
    setDismissed(true)
    inputRef.current?.focus()
  }

  function submit() {
    if (!canSend) return
    onSubmit(trimmed)
    lastSentRef.current = trimmed
    setValue('')
    setDismissed(false)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (paletteOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelected((i) => (i + 1) % matches.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelected((i) => (i - 1 + matches.length) % matches.length)
        return
      }
      if (e.key === 'Tab') {
        e.preventDefault()
        apply(selected)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setDismissed(true)
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        // A complete, argument-free command (`/help`) should just run —
        // making you press Enter twice to confirm what you already typed
        // would be a tax on the people who know the commands best.
        const exact = COMMANDS.find((c) => c.name === token && !c.args)
        if (exact) submit()
        else apply(selected)
        return
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      submit()
      return
    }

    if (e.key === 'Escape') {
      setValue('')
      return
    }

    // Recall the last thing you sent — standard terminal muscle memory, and
    // the fastest way to re-send something that failed to transmit.
    if (e.key === 'ArrowUp' && value === '' && lastSentRef.current) {
      e.preventDefault()
      setValue(lastSentRef.current)
    }
  }

  return (
    <div className="composer-wrap">
      {paletteOpen && (
        <div className="palette" role="listbox" aria-label="Commands">
          <div className="palette-label">Commands · ↑↓ to choose · tab to insert</div>
          <div className="palette-list">
            {matches.map((c, i) => (
              <button
                key={c.name}
                type="button"
                role="option"
                aria-selected={i === selected}
                className="palette-item"
                onMouseEnter={() => setSelected(i)}
                onClick={() => apply(i)}
              >
                <b>
                  {c.name}
                  {c.args ? ` ${c.args}` : ''}
                </b>
                <span>{c.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="composer" data-cooldown={cooling}>
        <span className="composer-prompt" aria-hidden="true">
          ›
        </span>

        <input
          ref={inputRef}
          type="text"
          value={value}
          maxLength={maxChars}
          onChange={(e) => {
            setValue(e.target.value)
            setDismissed(false)
          }}
          onKeyDown={onKeyDown}
          placeholder={PLACEHOLDER}
          aria-label="Message"
          autoComplete="off"
          autoCorrect="on"
          autoFocus
        />

        <svg className="meter" data-level={level} viewBox="0 0 22 22" aria-hidden="true">
          <circle className="track" cx="11" cy="11" r={RING_R} />
          <circle
            className="fill"
            cx="11"
            cy="11"
            r={RING_R}
            strokeDasharray={RING_C}
            strokeDashoffset={RING_C * (1 - Math.min(1, used))}
          />
        </svg>
        <span className="sr-only" aria-live="polite">
          {maxChars - value.length} characters left
        </span>

        <button
          className="send"
          onClick={submit}
          disabled={!canSend}
          aria-label={cooling ? 'Cooling down' : 'Send message'}
          title={cooling ? 'Slow down a moment' : 'Send'}
        >
          {cooling ? (
            <span style={{ fontSize: '0.75rem', fontWeight: 700 }}>
              {Math.ceil(cooldownMs / 1000)}
            </span>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 19V5M5 12l7-7 7 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      </div>

      <div className="composer-hint">
        <span>
          <kbd>/</kbd> commands
        </span>
        <span>
          <kbd>↑</kbd> last message
        </span>
        <span>
          <kbd>esc</kbd> clear
        </span>
      </div>
    </div>
  )
}
