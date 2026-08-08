import { memo } from 'react'
import Sigil from './Sigil'
import { hueFor } from '../utils/identity'

export interface FeedMessage {
  id: string
  uid: string
  handle: string
  text: string
  timestamp: Date
  expiresAt: number
  own: boolean
}

interface Props {
  msg: FeedMessage
  now: number
  ttlMs: number
  /** Repeat of the previous speaker — the header is redundant, so drop it. */
  grouped: boolean
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

/** Under 5 min left it fades; under 60s it is visibly on the way out. */
function phaseOf(remaining: number): 'live' | 'fading' | 'dying' {
  if (remaining <= 60_000) return 'dying'
  if (remaining <= 5 * 60_000) return 'fading'
  return 'live'
}

/**
 * One message.
 *
 * The gutter rail is the point of this component: its fill is the fraction of
 * the message's 30 minutes that remain, so a glance down the feed shows you
 * exactly how much of the conversation is about to disappear. Ephemerality
 * stops being a claim in the marketing copy and becomes something you watch.
 */
function MessageRow({ msg, now, ttlMs, grouped }: Props) {
  const remaining = Math.max(0, msg.expiresAt - now)
  const life = Math.min(100, (remaining / ttlMs) * 100)
  const phase = phaseOf(remaining)
  const minsLeft = Math.ceil(remaining / 60_000)

  return (
    <div
      className="msg"
      data-own={msg.own}
      data-phase={phase}
      style={{ ['--hue' as string]: hueFor(msg.handle) }}
    >
      <div
        className="msg-rail"
        style={{ ['--life' as string]: `${life}%` }}
        title={`${minsLeft} min left`}
      />

      <div>
        {!grouped && (
          <div className="msg-head">
            <Sigil handle={msg.handle} />
            <span className="msg-handle">{msg.handle}</span>
            {msg.own && <span className="msg-you">you</span>}
            <time className="msg-time" dateTime={msg.timestamp.toISOString()}>
              {formatTime(msg.timestamp)}
            </time>
          </div>
        )}
        <p className="msg-text">{msg.text}</p>
      </div>
    </div>
  )
}

// The feed re-renders every second to advance the rails; without this, 50 rows
// of text would be rebuilt each tick on phones that can't spare the work.
export default memo(MessageRow)
