import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../firebase'
import { useToast } from '../components/Toasts'
import Sigil from '../components/Sigil'
import {
  loadOpenReports,
  loadOpenSuggestions,
  resolveHandle,
  setBanned,
  setStatus,
  type Identity,
  type OpenReport,
  type OpenSuggestion
} from '../lib/admin'

type Resolved = Identity | null | 'loading'

function when(date: Date | null): string {
  return date
    ? date.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      })
    : '—'
}

/**
 * Moderation console, lazily loaded for admins only.
 *
 * Data is fetched on demand (and on Refresh) rather than streamed, so an
 * idle admin tab costs nothing against the Spark read quota.
 */
export default function Admin() {
  const { toast } = useToast()
  const [reports, setReports] = useState<OpenReport[] | null>(null)
  const [suggestions, setSuggestions] = useState<OpenSuggestion[] | null>(null)
  const [who, setWho] = useState<Record<string, Resolved>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([loadOpenReports(db), loadOpenSuggestions(db)])
      setReports(r)
      setSuggestions(s)
      const handles = [...new Set(r.map((x) => x.targetHandle))]
      setWho(Object.fromEntries(handles.map((h) => [h, 'loading' as const])))
      const resolved = await Promise.all(
        handles.map(async (h) => [h, await resolveHandle(db, h).catch(() => null)] as const)
      )
      setWho(Object.fromEntries(resolved))
    } catch (err) {
      console.error('Admin load failed:', err)
      toast('Could not load moderation data', 'error')
    }
  }, [toast])

  useEffect(() => {
    // Initial fetch: state is set once the requests resolve, not synchronously
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  async function act(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key)
    try {
      await fn()
      toast(done, 'success')
      await load()
    } catch (err) {
      console.error('Admin action failed:', err)
      toast('Action refused — check your admin access', 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <div className="ambient" aria-hidden="true" />
      <div className="shell">
        <header className="topbar">
          <span className="livedot" data-state="on" aria-hidden="true" />
          <div className="wordmark">
            <b>Chatspace</b>
            <span>Admin · moderation</span>
          </div>
          <div className="topbar-right">
            <button className="btn btn--ghost" onClick={load} disabled={busy !== null}>
              Refresh
            </button>
            <Link className="btn btn--ghost" to="/terminal">
              Chat
            </Link>
          </div>
        </header>

        <div className="feed">
          <div className="feed-inner admin">
            <section aria-labelledby="reports-h">
              <h2 id="reports-h" className="admin-h">
                Open reports {reports && <span>{reports.length}</span>}
              </h2>
              {reports === null ? (
                <p className="admin-empty">Loading…</p>
              ) : reports.length === 0 ? (
                <p className="admin-empty">No open reports.</p>
              ) : (
                reports.map((r) => {
                  const id = who[r.targetHandle]
                  return (
                    <article key={r.id} className="admin-card">
                      <div className="admin-row">
                        <Sigil handle={r.targetHandle} />
                        <b className="admin-handle">@{r.targetHandle}</b>
                        <span className="admin-meta">
                          reported by @{r.reporterHandle} · {when(r.createdAt)}
                        </span>
                      </div>
                      <div className="admin-id">
                        {id === 'loading' || id === undefined ? (
                          'Resolving…'
                        ) : id === null ? (
                          'No mapping for this handle (expired or never issued)'
                        ) : (
                          <>
                            <span>{id.email ?? 'no profile'}</span>
                            <code>{id.uid}</code>
                            {id.banned && <span className="admin-chip">banned</span>}
                            {id.stale && (
                              <span className="admin-chip" data-tone="warn">
                                mapping expired
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div className="admin-actions">
                        {id && id !== 'loading' && (
                          <button
                            className="btn btn--ghost btn--danger"
                            disabled={busy !== null}
                            onClick={() =>
                              act(
                                r.id + ':ban',
                                () => setBanned(db, id.uid, !id.banned),
                                id.banned
                                  ? `@${r.targetHandle} unbanned`
                                  : `@${r.targetHandle} banned`
                              )
                            }
                          >
                            {id.banned ? 'Unban' : 'Ban'}
                          </button>
                        )}
                        <button
                          className="btn btn--ghost"
                          disabled={busy !== null}
                          onClick={() =>
                            act(
                              r.id + ':resolve',
                              () => setStatus(db, 'reports', r.id, 'resolved'),
                              'Report resolved'
                            )
                          }
                        >
                          Resolve
                        </button>
                      </div>
                    </article>
                  )
                })
              )}
            </section>

            <section aria-labelledby="suggestions-h">
              <h2 id="suggestions-h" className="admin-h">
                Suggestions {suggestions && <span>{suggestions.length}</span>}
              </h2>
              {suggestions === null ? (
                <p className="admin-empty">Loading…</p>
              ) : suggestions.length === 0 ? (
                <p className="admin-empty">No open suggestions.</p>
              ) : (
                suggestions.map((s) => (
                  <article key={s.id} className="admin-card">
                    <p className="admin-text">{s.text}</p>
                    <div className="admin-row">
                      <span className="admin-meta">
                        @{s.submitterHandle} · {when(s.createdAt)}
                      </span>
                      <button
                        className="btn btn--ghost"
                        disabled={busy !== null}
                        onClick={() =>
                          act(
                            s.id + ':resolve',
                            () => setStatus(db, 'suggestions', s.id, 'resolved'),
                            'Suggestion resolved'
                          )
                        }
                      >
                        Resolve
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
