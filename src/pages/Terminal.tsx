import { useState, useRef, useEffect, useCallback } from 'react'
import { signOut } from 'firebase/auth'
import {
  collection,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  getDocs,
  runTransaction,
  doc,
  Timestamp,
  serverTimestamp,
  arrayUnion,
  increment
} from 'firebase/firestore'
import { auth, db } from '../firebase'
import { useUser, SESSION_KEY } from '../context/UserContext'
import { parseCommand } from '../utils/commandParser'

interface Message {
  id: string
  uid: string
  text: string
  handle: string
  timestamp: Date
  expiresAt: number
  type: 'user' | 'system'
  reported: boolean
}

interface SystemMessage {
  id: string
  text: string
  timestamp: Date
  type: 'system'
}

interface LocalMessage {
  id: string
  text: string
  timestamp: number
  type: 'system' | 'error'
}

interface ActivePoll {
  id: string
  question: string
  yesVotes: number
  noVotes: number
  voters: string[]
  creatorHandle: string
  expiresAt: number
}

const MAX_CHARS = 140
// Messages stay visible for 30 minutes — long enough to hold a real
// conversation, short enough that the feed is always fresh. Hard deletion
// is handled by a Firestore TTL policy on `expiresAt` (see README).
const TTL_MS = 30 * 60 * 1000
// Messages in their last 5 minutes fade out as a "catch it before it's gone" cue
const FADE_WINDOW_MS = 5 * 60 * 1000

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

function buildPulseBar(signalCount: number): string {
  const filled = Math.min(Math.floor(signalCount / 5), 10)
  const empty = 10 - filled
  return '\u2588'.repeat(filled) + '\u2591'.repeat(empty)
}

function buildVoteBar(yes: number, no: number, width = 20): string {
  const total = yes + no
  if (total === 0) return '\u2591'.repeat(width)
  const yesFill = Math.round((yes / total) * width)
  return '\u2588'.repeat(yesFill) + '\u2591'.repeat(width - yesFill)
}

function formatTTL(ms: number): string {
  if (ms <= 0) return '0:00'
  const totalSeconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

export default function Terminal() {
  const { user } = useUser()
  const [messages, setMessages] = useState<Message[]>([])
  const [systemMessages, setSystemMessages] = useState<SystemMessage[]>([])
  const [input, setInput] = useState('')
  const [localMessages, setLocalMessages] = useState<LocalMessage[]>([])
  const [rateLimited, setRateLimited] = useState(false)
  const [ttlDisplay, setTtlDisplay] = useState('--:--')
  const [nowTick, setNowTick] = useState(Date.now())
  const [activePoll, setActivePoll] = useState<ActivePoll | null>(null)
  const feedEndRef = useRef<HTMLDivElement>(null)
  const lastSendRef = useRef<number>(0)
  const messagesRef = useRef<Message[]>([])
  const welcomedRef = useRef(false)

  // Keep messagesRef in sync for use in interval callbacks
  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  // Auto-scroll on new messages
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, systemMessages, localMessages])

  // Real-time Firestore listener
  useEffect(() => {
    // Descending + limit keeps the NEWEST 50 live messages — ascending would
    // silently drop the most recent ones once the channel gets busy.
    const q = query(
      collection(db, 'messages'),
      where('expiresAt', '>', Timestamp.now()),
      orderBy('expiresAt', 'desc'),
      limit(50)
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const now = Date.now()
      const docs: Message[] = snapshot.docs
        .map((d) => {
          const data = d.data()
          return {
            id: d.id,
            uid: data.uid,
            text: data.text,
            handle: data.handle,
            timestamp: data.timestamp?.toDate() ?? new Date(),
            expiresAt: data.expiresAt.toMillis(),
            type: data.type as 'user' | 'system',
            reported: data.reported ?? false
          }
        })
        .filter((msg) => msg.expiresAt > now)

      setMessages(docs)
    })

    return () => unsubscribe()
  }, [])

  // Real-time active-poll listener (latest non-expired poll)
  useEffect(() => {
    const q = query(
      collection(db, 'polls'),
      where('expiresAt', '>', Timestamp.now()),
      orderBy('expiresAt', 'desc'),
      limit(1)
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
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
    })

    return () => unsubscribe()
  }, [])

  // Client-side TTL reaper (every 15s)
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now()
      const current = messagesRef.current
      const alive = current.filter((msg) => msg.expiresAt > now)
      const expiredCount = current.length - alive.length

      if (expiredCount > 0) {
        setMessages(alive)

        const sysMsg: SystemMessage = {
          id: `sys-${Date.now()}`,
          text: `*** ${expiredCount} signal(s) lost to the void ***`,
          timestamp: new Date(),
          type: 'system'
        }
        setSystemMessages((prev) => [...prev, sysMsg])

        // Auto-remove system message after 5 seconds
        setTimeout(() => {
          setSystemMessages((prev) => prev.filter((m) => m.id !== sysMsg.id))
        }, 5000)
      }
    }, 15000)

    return () => clearInterval(interval)
  }, [])

  // TTL countdown (every 1s)
  useEffect(() => {
    const interval = setInterval(() => {
      const current = messagesRef.current
      if (current.length === 0) {
        setTtlDisplay('--:--')
        return
      }

      // Find oldest message (lowest expiresAt)
      let oldest = current[0].expiresAt
      for (const msg of current) {
        if (msg.expiresAt < oldest) oldest = msg.expiresAt
      }

      const remaining = oldest - Date.now()
      setTtlDisplay(remaining > 0 ? formatTTL(remaining) : '0:00')
      setNowTick(Date.now())
    }, 1000)

    return () => clearInterval(interval)
  }, [])

  const pushLocal = useCallback((text: string, type: 'system' | 'error' = 'system') => {
    setLocalMessages((prev) => [
      ...prev,
      {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        timestamp: Date.now(),
        type
      }
    ])
  }, [])

  const handleSend = useCallback(async (text: string) => {
    if (!user) return

    const trimmed = text.trim()
    if (trimmed.length < 1 || trimmed.length > MAX_CHARS) return

    // Rate limit: 2 second cooldown
    if (Date.now() - lastSendRef.current < 2000) {
      setRateLimited(true)
      setTimeout(() => setRateLimited(false), 500)
      return
    }

    try {
      await addDoc(collection(db, 'messages'), {
        uid: user.uid,
        handle: user.handle,
        text: trimmed,
        timestamp: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + TTL_MS),
        type: 'user',
        reported: false
      })
      lastSendRef.current = Date.now()
    } catch (err) {
      console.error('Failed to send message:', err)
      pushLocal('*** ERROR: signal lost — message not sent. check connection ***', 'error')
    }
  }, [user, pushLocal])

  // Session welcome — tells the user who they are right now and how the
  // channel works, so the anonymity + freshness pitch is explicit on entry
  useEffect(() => {
    if (!user || welcomedRef.current) return
    welcomedRef.current = true
    pushLocal(`*** you are ${user.handle} this session — new login, new identity ***`)
    pushLocal('*** messages self-destruct after 30 minutes — /help for commands ***')
  }, [user, pushLocal])

  const handleCommand = useCallback(async (cmd: string) => {
    if (!user) return

    const result = parseCommand(cmd, {
      uid: user.uid,
      handle: user.handle,
      email: user.email
    })

    // Local-only output (help text, parser validation errors, unknown commands)
    if (result.type === 'local' || result.type === 'error') {
      if (Array.isArray(result.payload?.lines)) {
        result.payload.lines.forEach((line: string) => pushLocal(line, 'system'))
      } else {
        pushLocal(result.payload?.text ?? '*** ERROR: command failed ***', 'error')
      }
      return
    }

    // Firestore-backed commands
    try {
      switch (result.action) {
        case 'report':
          await addDoc(collection(db, 'reports'), {
            ...result.payload,
            createdAt: serverTimestamp()
          })
          pushLocal(`*** SIGNAL FLAGGED: @${result.payload.targetHandle} reported for review ***`)
          break

        case 'poll':
          await addDoc(collection(db, 'polls'), {
            question: result.payload.question,
            creatorUid: result.payload.creatorUid,
            creatorHandle: result.payload.creatorHandle,
            yesVotes: 0,
            noVotes: 0,
            voters: [],
            createdAt: serverTimestamp(),
            expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000)
          })
          pushLocal(`*** POLL LAUNCHED: "${result.payload.question}" — /vote yes|no ***`)
          break

        case 'suggest':
          await addDoc(collection(db, 'suggestions'), {
            ...result.payload,
            createdAt: serverTimestamp()
          })
          pushLocal('*** SUGGESTION TRANSMITTED — thanks for the signal ***')
          break

        case 'vote': {
          const pollsQuery = query(
            collection(db, 'polls'),
            where('expiresAt', '>', Timestamp.now()),
            orderBy('expiresAt', 'desc'),
            limit(1)
          )
          const pollSnap = await getDocs(pollsQuery)
          if (pollSnap.empty) {
            pushLocal('*** ERROR: no active poll to vote on ***', 'error')
            break
          }

          const pollRef = doc(db, 'polls', pollSnap.docs[0].id)
          await runTransaction(db, async (tx) => {
            const fresh = await tx.get(pollRef)
            if (!fresh.exists()) throw new Error('POLL_GONE')
            const voters: string[] = fresh.data().voters ?? []
            if (voters.includes(result.payload.voterUid)) {
              throw new Error('ALREADY_VOTED')
            }
            tx.update(pollRef, {
              [result.payload.choice === 'yes' ? 'yesVotes' : 'noVotes']: increment(1),
              voters: arrayUnion(result.payload.voterUid)
            })
          })
          pushLocal(`*** VOTE CAST: ${result.payload.choice.toUpperCase()} ***`)
          break
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_VOTED') {
        pushLocal('*** ERROR: you already voted on the active poll ***', 'error')
      } else {
        console.error('Command failed:', err)
        pushLocal('*** ERROR: command failed to transmit ***', 'error')
      }
    }
  }, [user, pushLocal])

  const submitInput = () => {
    const trimmed = input.trim()
    if (!trimmed) return

    if (trimmed.startsWith('/')) {
      handleCommand(trimmed)
    } else {
      handleSend(trimmed)
    }
    setInput('')
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    submitInput()
  }

  const handleExit = () => {
    // Clearing the session marker guarantees a fresh handle on the next login
    sessionStorage.removeItem(SESSION_KEY)
    signOut(auth).catch((err) => console.error('Sign-out failed:', err))
  }

  const remaining = MAX_CHARS - input.length
  const signalCount = messages.length
  // Distinct handles among live messages — cheap presence signal, zero extra reads
  const liveUsers = new Set(messages.map((m) => m.handle)).size

  // Hide polls that expired since the snapshot query was last bound
  const livePoll = activePoll && activePoll.expiresAt > Date.now() ? activePoll : null
  const pollTotalVotes = livePoll ? livePoll.yesVotes + livePoll.noVotes : 0
  const pollHasVoted = livePoll ? livePoll.voters.includes(user?.uid ?? '') : false

  // Merge Firestore messages, TTL system notices, and local command output for rendering
  const feedItems = [
    ...messages.map((m) => ({
      id: m.id,
      kind: m.type === 'system' ? ('system' as const) : ('user' as const),
      timestamp: m.timestamp,
      handle: m.handle,
      text: m.text,
      sortKey: m.timestamp.getTime(),
      uid: m.uid,
      expiresAt: m.expiresAt
    })),
    ...systemMessages.map((m) => ({
      id: m.id,
      kind: 'system' as const,
      timestamp: m.timestamp,
      handle: '',
      text: m.text,
      sortKey: m.timestamp.getTime(),
      uid: '',
      expiresAt: 0
    })),
    ...localMessages.map((m) => ({
      id: m.id,
      kind: m.type === 'error' ? ('error' as const) : ('system' as const),
      timestamp: new Date(m.timestamp),
      handle: '',
      text: m.text,
      sortKey: m.timestamp,
      uid: '',
      expiresAt: 0
    }))
  ].sort((a, b) => a.sortKey - b.sortKey)

  return (
    <div className="terminal-container">
      {/* Header */}
      <div className="terminal-header">
        <span>UPNG CHATSPACE | LIVE ANONYMOUS CHANNEL</span>
        <span>
          {user?.handle}{' '}
          <button
            onClick={handleExit}
            className="terminal-exit"
            aria-label="Sign out"
          >
            [EXIT]
          </button>
        </span>
      </div>

      {/* Message Feed */}
      <div className="terminal-feed">
        <div className="terminal-feed-inner">
          {messages.length === 0 && (
            <div style={{ marginBottom: '0.25rem', color: 'var(--system)' }}>
              *** channel is quiet — be the first signal. nobody knows it&apos;s you ***
            </div>
          )}
          {feedItems.map((msg) => (
            <div key={msg.id} style={{ marginBottom: '0.25rem' }}>
              {msg.kind === 'user' ? (
                <span
                  className={
                    msg.expiresAt > 0 && msg.expiresAt - nowTick < FADE_WINDOW_MS
                      ? 'msg-fading'
                      : undefined
                  }
                  style={{ color: 'var(--text)' }}
                >
                  [{formatTime(msg.timestamp)}]{' '}
                  <span style={{ color: msg.uid === user?.uid ? 'var(--self)' : 'var(--text)' }}>
                    {msg.handle}
                  </span>
                  {' '}&gt; {msg.text}
                </span>
              ) : (
                <span style={{ color: msg.kind === 'error' ? 'var(--warn)' : 'var(--system)' }}>
                  [{formatTime(msg.timestamp)}] {msg.text}
                </span>
              )}
            </div>
          ))}
          <div ref={feedEndRef} />
        </div>
      </div>

      {/* Live Poll */}
      {livePoll && (
        <div className="terminal-poll">
          <div className="terminal-poll-q">
            [POLL] {livePoll.question}{' '}
            <span style={{ color: 'var(--text)' }}>— {livePoll.creatorHandle}</span>
          </div>
          <div className="terminal-poll-bar">
            <span style={{ color: 'var(--text)' }}>YES {livePoll.yesVotes}</span>{' '}
            {buildVoteBar(livePoll.yesVotes, livePoll.noVotes)}{' '}
            <span style={{ color: 'var(--warn)' }}>{livePoll.noVotes} NO</span>{' '}
            | {pollTotalVotes} vote{pollTotalVotes === 1 ? '' : 's'}{' '}
            | {pollHasVoted ? 'YOU VOTED' : '/vote yes|no'}
          </div>
        </div>
      )}

      {/* Pulse Bar */}
      <div className="terminal-pulse">
        [LIVE] {buildPulseBar(signalCount)} {signalCount} signals | {liveUsers} chatting now | NEXT FADE: {ttlDisplay}
      </div>

      {/* Input Bar */}
      <div className={`terminal-input${rateLimited ? ' terminal-input--flash' : ''}`}>
        <span>{user?.handle} &gt;&nbsp;</span>
        <input
          type="text"
          value={input}
          onChange={(e) => {
            if (e.target.value.length <= MAX_CHARS) {
              setInput(e.target.value)
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder="Say something... it's gone in 30 min"
          maxLength={MAX_CHARS}
          autoFocus
          aria-label="Message input"
        />
        <span style={{ color: remaining < 10 ? 'var(--warn)' : 'var(--text)' }}>
          {remaining}/{MAX_CHARS}
        </span>
        <button
          className="terminal-send"
          onClick={submitInput}
          disabled={input.trim().length === 0}
          aria-label="Send message"
        >
          [SEND]
        </button>
      </div>
    </div>
  )
}
