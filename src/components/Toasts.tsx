import { createContext, useCallback, useContext, useMemo, useRef, useState, ReactNode } from 'react'

export type ToastTone = 'info' | 'success' | 'error'

interface Toast {
  id: string
  text: string
  tone: ToastTone
  leaving: boolean
}

interface ToastApi {
  /** Show a transient confirmation. Toasts never require dismissal. */
  toast: (text: string, tone?: ToastTone) => void
}

const ToastContext = createContext<ToastApi>({ toast: () => {} })

const VISIBLE_MS = 3200
const EXIT_MS = 260
const MAX_STACK = 3

const GLYPH: Record<ToastTone, string> = {
  info: '›',
  success: '✓',
  error: '!'
}

/**
 * Transient feedback that lives outside the transcript.
 *
 * Confirmations like "vote cast" used to be written into the message feed as
 * fake system lines, which permanently polluted the conversation with UI
 * chatter. Anything that is feedback about *your own action* belongs here and
 * disappears; only things worth reading later stay in the feed.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const toast = useCallback((text: string, tone: ToastTone = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev, { id, text, tone, leaving: false }].slice(-MAX_STACK))

    // Animate out first, then unmount — otherwise the stack snaps upward
    timers.current.push(
      setTimeout(() => {
        setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)))
        timers.current.push(
          setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), EXIT_MS)
        )
      }, VISIBLE_MS)
    )
  }, [])

  const api = useMemo(() => ({ toast }), [toast])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast" data-tone={t.tone} data-leaving={t.leaving}>
            <span aria-hidden="true">{GLYPH[t.tone]}</span>
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

// The hook lives beside its provider on purpose; fast refresh just reloads this file.
// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastContext)
