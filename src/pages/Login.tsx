import { useEffect, useRef, useState } from 'react'
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider
} from 'firebase/auth'
import { auth } from '../firebase'
import { useUser } from '../context/UserContext'

const BOOT_LINES = [
  'UPNG CHATSPACE v1.2',
  'UNIVERSITY OF PAPUA NEW GUINEA',
  'LIVE ANONYMOUS CHAT — STUDENTS + STAFF',
  '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
  'NO NAMES. NO PROFILES. NO HISTORY.',
  'FRESH IDENTITY EVERY LOGIN........ OK',
  'MESSAGES SELF-DESTRUCT IN 30 MIN.. OK',
  '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
  'SIGN IN WITH YOUR upng.ac.pg EMAIL.',
]

const SEPARATOR_COLOR = 'var(--system)'
const TEXT_COLOR      = 'var(--text)'

// User dismissed the popup themselves — not an error, say nothing
const IGNORED_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request'
])

// Popup can't work in this environment (blocked, standalone PWA, in-app
// browser, no window.open) — fall back to the full-page redirect flow
const REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported'
])

function mapAuthError(code?: string): string {
  switch (code) {
    case 'auth/unauthorized-domain':
      return 'ERROR: This domain is not authorized for sign-in. Contact the admin.'
    case 'auth/network-request-failed':
      return 'ERROR: Network failure. Check your connection and try again.'
    case 'auth/too-many-requests':
      return 'ERROR: Too many attempts. Wait a moment and try again.'
    case 'auth/user-disabled':
      return 'ACCESS DENIED: This account has been disabled.'
    case 'auth/operation-not-allowed':
      return 'ERROR: Google sign-in is not enabled for this project. Contact the admin.'
    default:
      return 'ERROR: Authentication failed. Try again.'
  }
}

function buildProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider()
  // Always show the account chooser — on shared lab machines the wrong
  // cached account would otherwise sign in silently and get domain-rejected
  provider.setCustomParameters({ prompt: 'select_account' })
  return provider
}

export default function Login() {
  const { error: ctxError, clearError } = useUser()

  const [displayedLines, setDisplayedLines] = useState<string[]>([])
  const [done, setDone]             = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [busy, setBusy]             = useState(false)
  const bootTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const visibleError = ctxError ?? localError

  // If we came back from a redirect sign-in, surface any failure it carried.
  // (Success needs no handling here — onAuthStateChanged routes to /terminal.)
  useEffect(() => {
    getRedirectResult(auth).catch((err: unknown) => {
      const code = (err as { code?: string }).code
      setLocalError(mapAuthError(code))
    })
  }, [])

  // Typewriter boot sequence — setInterval so cleanup is one clearInterval call
  useEffect(() => {
    const state = { lineIdx: 0, charIdx: 0, pause: 6 }
    const displayed: string[] = []

    const id = setInterval(() => {
      // Inter-line pause countdown
      if (state.pause > 0) {
        state.pause--
        return
      }

      if (state.lineIdx >= BOOT_LINES.length) {
        clearInterval(id)
        setDone(true)
        return
      }

      const target      = BOOT_LINES[state.lineIdx]
      const isSeparator = target.startsWith('━')

      if (isSeparator) {
        displayed[state.lineIdx] = target
        setDisplayedLines([...displayed])
        state.lineIdx++
        state.charIdx = 0
        state.pause   = 6          // ~72ms gap after separator
      } else if (state.charIdx < target.length) {
        state.charIdx++
        displayed[state.lineIdx] = target.slice(0, state.charIdx)
        setDisplayedLines([...displayed])
      } else {
        state.lineIdx++
        state.charIdx = 0
        state.pause   = 6          // ~72ms gap after each line
      }
    }, 12)

    bootTimerRef.current = id
    return () => clearInterval(id)
  }, [])

  // Tap/click anywhere finishes the boot sequence instantly
  const skipBoot = () => {
    if (done) return
    if (bootTimerRef.current) clearInterval(bootTimerRef.current)
    setDisplayedLines([...BOOT_LINES])
    setDone(true)
  }

  async function handleAuth() {
    setLocalError(null)
    clearError()
    setBusy(true)
    try {
      await signInWithPopup(auth, buildProvider())
      // Success — stay busy; onAuthStateChanged swaps the route momentarily
    } catch (err: unknown) {
      const code = (err as { code?: string }).code ?? ''

      if (IGNORED_CODES.has(code)) {
        setBusy(false)
        return
      }

      if (REDIRECT_FALLBACK_CODES.has(code)) {
        try {
          await signInWithRedirect(auth, buildProvider())
          return // page is navigating away — keep the busy state
        } catch (redirectErr: unknown) {
          setLocalError(mapAuthError((redirectErr as { code?: string }).code))
          setBusy(false)
          return
        }
      }

      setLocalError(mapAuthError(code))
      setBusy(false)
    }
  }

  return (
    <div
      onClick={skipBoot}
      style={{
        height: '100%',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '15vh',
        backgroundColor: 'var(--bg)'
      }}
    >
      <div style={{ maxWidth: '520px', width: '100%', padding: '0 1.5rem' }}>

        {/* Boot lines */}
        {displayedLines.map((line, i) => (
          <p
            key={i}
            style={{
              color: line.startsWith('━') ? SEPARATOR_COLOR : TEXT_COLOR,
              marginBottom: '0.15rem',
              whiteSpace: 'pre',
              lineHeight: '1.7'
            }}
          >
            {line}
            {/* Blinking cursor trails the last typed line */}
            {i === displayedLines.length - 1 && !done && (
              <span className="cursor" />
            )}
          </p>
        ))}

        {/* Post-sequence UI */}
        {done && (
          <>
            {visibleError && (
              <p
                role="alert"
                style={{
                  color: 'var(--warn)',
                  marginTop: '1rem',
                  letterSpacing: '0.03em',
                  lineHeight: '1.5'
                }}
              >
                {visibleError}
              </p>
            )}

            <button
              onClick={handleAuth}
              disabled={busy}
              className="login-auth-btn"
            >
              {busy ? '[ AUTHENTICATING... ]' : '[ AUTHENTICATE WITH UPNG EMAIL ]'}
            </button>

            <p style={{
              color: 'var(--system)',
              marginTop: '0.75rem',
              fontSize: '0.8rem',
              lineHeight: '1.5'
            }}>
              If the sign-in window does not appear, allow pop-ups for this
              site — or try again and we&apos;ll route you through a full-page
              sign-in instead.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
