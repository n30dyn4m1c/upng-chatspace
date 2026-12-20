import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { signOut } from 'firebase/auth'
import { Link } from 'react-router-dom'
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  getDocs,
  Timestamp
} from 'firebase/firestore'
import { auth, db } from '../firebase'
import { useUser, SESSION_KEY } from '../context/UserContext'
import { parseCommand } from '../utils/commandParser'
import { MESSAGE_TTL_MS } from '../utils/payloads'
import { voterToken } from '../utils/voterToken'
import { deniedText, isPermissionDenied, networkText, type WriteAction } from '../utils/writeErrors'
import {
  AlreadyVotedError,
  createPoll,
  fileReport,
  fileSuggestion,
  postMessage,
  vote
} from '../lib/writes'
import { useToast } from '../components/Toasts'
import MessageRow, { FeedMessage } from '../components/MessageRow'
import PollCard, { ActivePoll } from '../components/PollCard'
import StatusRail from '../components/StatusRail'
import Composer from '../components/Composer'
import IdentityReveal from '../components/IdentityReveal'
import Sigil from '../components/Sigil'

interface Note {
  id: string
  text: string
  timestamp: number
  kind: 'system' | 'error'
}

/** Messages and system notes interleaved into one chronological transcript. */
type StreamItem =
  | { kind: 'msg'; key: string; at: number; msg: FeedMessage; grouped: boolean }
  | { kind: 'note'; key: string; at: number; note: Note }

const MAX_CHARS = 140
// Messages stay visible for 30 minutes — long enough to hold a real
// conversation, short enough that the feed is always fresh. Hard deletion
// is handled by a Firestore TTL policy on `expiresAt` (see README).
const TTL_MS = MESSAGE_TTL_MS
// The rules require more than 2 s between two sends, measured on the server.
// The extra half second absorbs network jitter between client and server.
const COOLDOWN_MS = 2500
// The feed advances on a slow tick and lets CSS interpolate the message life
// rails in between, so 50 rows aren't rebuilt every second on a cheap phone.
const FEED_TICK_MS = 10_000
// A user is "following" the feed while within this distance of the bottom
const AT_BOTTOM_PX = 80
// Marks that the identity reveal has already played this browser session
const REVEAL_KEY = 'chatspace-revealed'
// Most system notes anyone will ever scroll back to
const MAX_NOTES = 30

export default function Terminal() {
  const { user, isAdmin, checkBanned } = useUser()
  const { toast } = useToast()

  const [messages, setMessages] = useState<FeedMessage[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [activePoll, setActivePoll] = useState<ActivePoll | null>(null)
  // This user's voter token for the active poll (a hash, so it is async)
  const [myToken, setMyToken] = useState<{ pollId: string; token: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [countdownMs, setCountdownMs] = useState<number | null>(null)
  const [cooldownMs, setCooldownMs] = useState(0)
  const [online, setOnline] = useState(true)
  const [unread, setUnread] = useState(0)
  const [showReveal, setShowReveal] = useState(() => sessionStorage.getItem(REVEAL_KEY) === null)

  const feedRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const followingRef = useRef(true)
  const lastSendRef = useRef(0)
  const messagesRef = useRef<FeedMessage[]>([])
  const seenCountRef = useRef(0)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  const pushNote = useCallback((text: string, kind: 'system' | 'error' = 'system') => {
    setNotes((prev) =>
      [
        ...prev,
        {
          id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          text,
          timestamp: Date.now(),
          kind
        }
        // Notes have no TTL of their own, so a tab left open all day would
        // otherwise grow an unbounded transcript of expiry notices
      ].slice(-MAX_NOTES)
    )
  }, [])

  /* ---------------------------------------------------------------- live data */

  useEffect(() => {
    // Descending + limit keeps the NEWEST 50 live messages — ascending would
    // silently drop the most recent ones once the channel gets busy.
    const q = query(
      collection(db, 'messages'),
      where('expiresAt', '>', Timestamp.now()),
      orderBy('expiresAt', 'desc'),
      limit(50)
    )

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setOnline(true)
        const cutoff = Date.now()
        const docs: FeedMessage[] = snapshot.docs
          .map((d) => {
            const data = d.data()
            return {
              id: d.id,
              handle: data.handle as string,
              text: data.text as string,
              timestamp: data.timestamp?.toDate() ?? new Date(),
              expiresAt: data.expiresAt.toMillis() as number,
              own: false
            }
          })
          .filter((m) => m.expiresAt > cutoff)
          .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

        setMessages(docs)
      },
      (err) => {
        console.error('Message stream error:', err)
        setOnline(false)
      }
    )

    return () => unsubscribe()
  }, [])

  useEffect(() => {
    const q = query(
      collection(db, 'polls'),
      where('expiresAt', '>', Timestamp.now()),
      orderBy('expiresAt', 'desc'),
      limit(1)
    )

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          setActivePoll(null)
          return
        }
        const d = snapshot.docs[0]
        const data = d.data()
        setActivePoll({
          id: d.id,
          question: data.question,
          yesVotes: data.yesVotes ?? 0,
          noVotes: data.noVotes ?? 0,
          voters: data.voters ?? [],
          creatorHandle: data.creatorHandle ?? '',
          expiresAt: data.expiresAt.toMillis()
        })
      },
      (err) => console.error('Poll stream error:', err)
    )

    return () => unsubscribe()
  }, [])

  const uid = user?.uid
  const activePollId = activePoll?.id
  useEffect(() => {
    if (!uid || !activePollId) return
    let live = true
    voterToken(uid, activePollId).then((token) => {
      if (live) setMyToken({ pollId: activePollId, token })
    })
    return () => {
      live = false
    }
  }, [uid, activePollId])

  // Network state — a dead connection in a lecture hall should be visible in
  // the rail, not discovered when a message silently fails to send.
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  /* ------------------------------------------------------------------- clocks */

  // Slow tick: drains the message life rails and reaps anything expired
  useEffect(() => {
    const id = setInterval(() => {
      const stamp = Date.now()
      setNow(stamp)

      const current = messagesRef.current
      const alive = current.filter((m) => m.expiresAt > stamp)
      const lost = current.length - alive.length
      if (lost > 0) {
        setMessages(alive)
        pushNote(
          lost === 1
            ? '1 message expired and was deleted'
            : `${lost} messages expired and were deleted`
        )
      }
    }, FEED_TICK_MS)
    return () => clearInterval(id)
  }, [pushNote])

  // Fast tick: only the "next fade" countdown, which needs to move every second
  useEffect(() => {
    const id = setInterval(() => {
      const current = messagesRef.current
      if (current.length === 0) {
        setCountdownMs(null)
        return
      }
      const oldest = current.reduce((min, m) => Math.min(min, m.expiresAt), Infinity)
      setCountdownMs(Math.max(0, oldest - Date.now()))
    }, 1000)
    return () => clearInterval(id)
  }, [])

  // Send cooldown countdown
  useEffect(() => {
    if (cooldownMs <= 0) return
    const id = setInterval(() => {
      const left = COOLDOWN_MS - (Date.now() - lastSendRef.current)
      setCooldownMs(left > 0 ? left : 0)
    }, 200)
    return () => clearInterval(id)
    // Keyed on whether a cooldown is running, not its value — otherwise the
    // interval is torn down and rebuilt on every one of its own ticks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cooldownMs > 0])

  /* ------------------------------------------------------------------ scrolling */

  // Follow the conversation only when you're already at the bottom. Yanking
  // the viewport while someone is reading back is the most common way a chat
  // app loses trust, and it used to happen on every inbound message.
  const onFeedScroll = useCallback(() => {
    const el = feedRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const following = distance < AT_BOTTOM_PX
    followingRef.current = following
    if (following) setUnread(0)
  }, [])

  const jumpToLatest = useCallback(() => {
    followingRef.current = true
    setUnread(0)
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    const total = messages.length + notes.length
    const added = total - seenCountRef.current
    seenCountRef.current = total

    if (followingRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' })
    } else if (added > 0) {
      setUnread((n) => n + added)
    }
  }, [messages, notes])

  /* ------------------------------------------------------------------- actions */

  /** Explain a refused or failed write: banned, rules-rejected, or offline. */
  const reportWriteError = useCallback(
    async (action: WriteAction, err: unknown) => {
      if (isPermissionDenied(err)) {
        // A ban signs the user out with its own message on the login screen
        if (await checkBanned()) return
        toast(deniedText(action), 'error')
        return
      }
      console.error(`Write failed (${action}):`, err)
      if (action === 'message') setOnline(false)
      toast(networkText(action), 'error')
    },
    [checkBanned, toast]
  )

  const sendMessage = useCallback(
    async (text: string) => {
      if (!user) return
      if (text.length < 1 || text.length > MAX_CHARS) return

      if (Date.now() - lastSendRef.current < COOLDOWN_MS) {
        setCooldownMs(COOLDOWN_MS - (Date.now() - lastSendRef.current))
        return
      }

      lastSendRef.current = Date.now()
      setCooldownMs(COOLDOWN_MS)
      followingRef.current = true

      try {
        await postMessage(db, user.uid, user.handle, text)
      } catch (err) {
        await reportWriteError('message', err)
      }
    },
    [user, reportWriteError]
  )

  const castVote = useCallback(
    async (choice: 'yes' | 'no') => {
      if (!user) return
      const pollsQuery = query(
        collection(db, 'polls'),
        where('expiresAt', '>', Timestamp.now()),
        orderBy('expiresAt', 'desc'),
        limit(1)
      )
      const snap = await getDocs(pollsQuery)
      if (snap.empty) {
        toast('No active poll to vote on', 'error')
        return
      }

      try {
        await vote(db, user.uid, snap.docs[0].id, choice)
        toast(`Vote cast — ${choice.toUpperCase()}`, 'success')
      } catch (err) {
        if (err instanceof AlreadyVotedError) {
          toast('You already voted on this poll', 'error')
        } else {
          await reportWriteError('vote', err)
        }
      }
    },
    [user, toast, reportWriteError]
  )

  const runCommand = useCallback(
    async (cmd: string) => {
      if (!user) return

      const result = parseCommand(cmd, { handle: user.handle })

      // Reference output (help, whoami) belongs in the transcript where it can
      // be scrolled back to; validation errors are transient, so they toast.
      if (result.type === 'local' || result.type === 'error') {
        if ('lines' in result.payload) {
          result.payload.lines.forEach((line) => pushNote(line))
        } else {
          toast(result.payload.text, 'error')
        }
        return
      }

      if (result.action === 'vote') {
        await castVote(result.payload.choice)
        return
      }

      try {
        switch (result.action) {
          case 'report':
            await fileReport(db, user.handle, result.payload.targetHandle)
            toast(`@${result.payload.targetHandle} flagged for review`, 'success')
            break

          case 'poll':
            await createPoll(db, user.uid, user.handle, result.payload.question)
            toast('Poll is live — tap Yes or No to vote', 'success')
            break

          case 'suggest':
            await fileSuggestion(db, user.handle, result.payload.text)
            toast('Suggestion sent — thanks', 'success')
            break
        }
      } catch (err) {
        await reportWriteError(result.action === 'suggest' ? 'suggest' : result.action, err)
      }
    },
    [user, pushNote, toast, castVote, reportWriteError]
  )

  const handleSubmit = useCallback(
    (text: string) => {
      if (text.startsWith('/')) runCommand(text)
      else sendMessage(text)
    },
    [runCommand, sendMessage]
  )

  const handleExit = useCallback(() => {
    // Clearing both markers guarantees a fresh handle — and a fresh reveal —
    // on the next login
    sessionStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(REVEAL_KEY)
    signOut(auth).catch((err) => console.error('Sign-out failed:', err))
  }, [])

  /* -------------------------------------------------------------------- render */

  const livePoll = activePoll && activePoll.expiresAt > now ? activePoll : null
  const hasVoted =
    livePoll && myToken?.pollId === livePoll.id ? livePoll.voters.includes(myToken.token) : false
  const people = useMemo(() => new Set(messages.map((m) => m.handle)).size, [messages])

  // One chronological stream of messages and system notes
  const stream = useMemo<StreamItem[]>(() => {
    const items: StreamItem[] = [
      ...messages.map<StreamItem>((m) => ({
        kind: 'msg',
        key: m.id,
        at: m.timestamp.getTime(),
        // Ownership is by handle: messages carry no uid. The rules let only
        // the uid that holds a handle's live mapping post under it, so two
        // people can't share a handle at the same time.
        msg: { ...m, own: m.handle === user?.handle },
        grouped: false
      })),
      ...notes.map<StreamItem>((n) => ({
        kind: 'note',
        key: n.id,
        at: n.timestamp,
        note: n
      }))
    ].sort((a, b) => a.at - b.at)

    // Consecutive messages from one handle share a header
    let prevHandle: string | null = null
    for (const item of items) {
      if (item.kind === 'msg') {
        item.grouped = item.msg.handle === prevHandle
        prevHandle = item.msg.handle
      } else {
        prevHandle = null
      }
    }
    return items
  }, [messages, notes, user?.handle])

  return (
    <>
      <div className="ambient" aria-hidden="true" />

      {showReveal && user && (
        <IdentityReveal
          handle={user.handle}
          onDone={() => {
            sessionStorage.setItem(REVEAL_KEY, '1')
            setShowReveal(false)
          }}
        />
      )}

      <div className="shell">
        <header className="topbar">
          <span className="livedot" data-state={online ? 'on' : 'off'} aria-hidden="true" />
          <div className="wordmark">
            <b>Chatspace</b>
            <span>UPNG · anonymous · 30 min</span>
          </div>

          <div className="topbar-right">
            {user && (
              <span className="idchip" title="Your identity for this session">
                <Sigil handle={user.handle} />
                <b>{user.handle}</b>
              </span>
            )}
            {isAdmin && (
              <Link className="btn btn--ghost" to="/admin">
                Admin
              </Link>
            )}
            <button className="btn btn--ghost btn--danger" onClick={handleExit}>
              Exit
            </button>
          </div>
        </header>

        <div style={{ position: 'relative', display: 'flex', flex: 1, minHeight: 0 }}>
          <div className="feed" ref={feedRef} onScroll={onFeedScroll}>
            <div className="feed-inner">
              {stream.length === 0 ? (
                <div className="empty">
                  <div className="empty-glyph" aria-hidden="true">
                    ◈
                  </div>
                  <h2>The channel is quiet</h2>
                  <p>
                    Be the first signal. Nobody knows it&apos;s you, and in thirty minutes
                    there&apos;s no trace it happened.
                  </p>
                </div>
              ) : (
                stream.map((item) =>
                  item.kind === 'msg' ? (
                    <MessageRow
                      key={item.key}
                      msg={item.msg}
                      now={now}
                      ttlMs={TTL_MS}
                      grouped={item.grouped}
                    />
                  ) : (
                    <div key={item.key} className="sysline" data-kind={item.note.kind}>
                      <i aria-hidden="true">::</i>
                      <pre>{item.note.text}</pre>
                    </div>
                  )
                )
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          {unread > 0 && (
            <button className="btn jump" onClick={jumpToLatest}>
              ↓ {unread} new
            </button>
          )}
        </div>

        {livePoll && <PollCard poll={livePoll} hasVoted={hasVoted} onVote={castVote} />}

        <StatusRail
          signals={messages.length}
          people={people}
          nextFadeMs={countdownMs}
          online={online}
        />

        <Composer maxChars={MAX_CHARS} cooldownMs={cooldownMs} onSubmit={handleSubmit} />
      </div>
    </>
  )
}
