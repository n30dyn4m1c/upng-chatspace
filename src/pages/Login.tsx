import { useEffect, useRef, useState } from 'react'
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider
} from 'firebase/auth'
import { auth } from '../firebase'
import { useUser } from '../context/UserContext'

// The one line still typed out character by character. The old boot sequence
// made everyone wait through nine lines of ASCII before they could sign in;
// keeping a single line preserves the terminal arrival without taxing the
// hundredth visit.
const TYPED = 'Campus is talking right now.'
const TYPE_MS = 34

// User dismissed the popup themselves — not an error, say nothing
const IGNORED_CODES = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])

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
      return 'This domain is not authorised for sign-in. Contact the admin.'
    case 'auth/network-request-failed':
      return 'Network failure. Check your connection and try again.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.'
    case 'auth/user-disabled':
      return 'Access denied — this account has been disabled.'
    case 'auth/operation-not-allowed':
      return 'Google sign-in is not enabled for this project. Contact the admin.'
    default:
      return 'Authentication failed. Try again.'
  }
}

function buildProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider()
  // Always show the account chooser — on shared lab machines the wrong
  // cached account would otherwise sign in silently and get domain-rejected
  provider.setCustomParameters({ prompt: 'select_account' })
  return provider
}

const PILLARS = [
  {
    title: 'No names',
    body: 'A random handle every login. Your email is never shown.',
    icon: (
      <path
        d="M12 3l7 4v5c0 4-3 7-7 9-4-2-7-5-7-9V7l7-4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    )
  },
  {
    title: 'No history',
    body: 'Nothing is archived. There is no profile to look up later.',
    icon: (
      <>
        <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M5 5l14 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </>
    )
  },
  {
    title: '30 minutes',
    body: 'Every message deletes itself. Miss it and it never happened.',
    icon: (
      <>
        <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M12 7.5V12l3 2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </>
    )
  }
]

export default function Login() {
  const { error: ctxError, clearError } = useUser()

  // Reduced-motion users get the full line at once instead of the typing effect
  const [reducedMotion] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  )
  const [typed, setTyped] = useState(() => (reducedMotion ? TYPED : ''))
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const visibleError = ctxError ?? localError
  const typingDone = typed.length === TYPED.length

  // If we came back from a redirect sign-in, surface any failure it carried.
  // (Success needs no handling here — onAuthStateChanged routes to /terminal.)
  useEffect(() => {
    getRedirectResult(auth).catch((err: unknown) => {
      setLocalError(mapAuthError((err as { code?: string }).code))
    })
  }, [])

  useEffect(() => {
    if (reducedMotion) return
    let i = 0
    const id = setInterval(() => {
      i++
      setTyped(TYPED.slice(0, i))
      if (i >= TYPED.length) clearInterval(id)
    }, TYPE_MS)
    timerRef.current = id
    return () => clearInterval(id)
  }, [reducedMotion])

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
    <>
      <div className="ambient" aria-hidden="true" />

      <main className="entry">
        <div className="entry-inner">
          <span className="entry-badge">
            <span className="livedot" aria-hidden="true" />
            University of Papua New Guinea
          </span>

          <h1 className="entry-title">
            <span>
              {typed}
              {!typingDone && <span className="caret" aria-hidden="true" />}
            </span>
            <em>Nobody knows who.</em>
          </h1>

          <p className="entry-sub">
            One live channel for UPNG students and staff. You arrive as someone new every time, and
            everything said here is deleted thirty minutes after it&apos;s said.
          </p>

          <div className="pillars">
            {PILLARS.map((p, i) => (
              <div
                className="pillar"
                key={p.title}
                style={{ animationDelay: `${400 + i * 110}ms` }}
              >
                <span className="pillar-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24">{p.icon}</svg>
                </span>
                <span>
                  <b>{p.title}</b>
                  <span>{p.body}</span>
                </span>
                <span className="pillar-ok" aria-hidden="true">
                  OK
                </span>
              </div>
            ))}
          </div>

          {visibleError && (
            <div className="entry-alert" role="alert">
              <span aria-hidden="true">!</span>
              <span>{visibleError}</span>
            </div>
          )}

          <button onClick={handleAuth} disabled={busy} className="btn btn--primary btn--lg">
            {busy ? 'Opening sign-in…' : 'Continue with UPNG email'}
          </button>

          <p className="entry-note">
            Any <b>upng.ac.pg</b> address, students and staff. If no sign-in window appears, allow
            pop-ups — or press the button again and we&apos;ll route you through a full-page
            sign-in.
          </p>
        </div>
      </main>
    </>
  )
}
