import { useState } from 'react'

export interface ActivePoll {
  id: string
  question: string
  yesVotes: number
  noVotes: number
  voters: string[]
  creatorHandle: string
  expiresAt: number
}

interface Props {
  poll: ActivePoll
  hasVoted: boolean
  onVote: (choice: 'yes' | 'no') => Promise<void>
}

function hoursLeft(expiresAt: number): string {
  const ms = expiresAt - Date.now()
  if (ms <= 0) return 'closed'
  const hours = Math.floor(ms / 3_600_000)
  if (hours >= 1) return `${hours}h left`
  return `${Math.max(1, Math.ceil(ms / 60_000))}m left`
}

/**
 * The live poll.
 *
 * Voting used to require typing `/vote yes`, which meant most people scrolling
 * past a poll never voted at all. The card now carries its own buttons — the
 * slash command still works for anyone who prefers the keyboard, but the
 * primary path is a single tap on the thing you are already looking at.
 */
export default function PollCard({ poll, hasVoted, onVote }: Props) {
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null)

  const total = poll.yesVotes + poll.noVotes
  const yesPct = total === 0 ? 50 : Math.round((poll.yesVotes / total) * 100)
  const locked = hasVoted || busy !== null

  async function cast(choice: 'yes' | 'no') {
    if (locked) return
    setBusy(choice)
    try {
      await onVote(choice)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="poll" aria-label="Active poll">
      <div className="poll-top">
        <span className="poll-tag">Live poll</span>
        <span className="poll-meta">
          {poll.creatorHandle} · {hoursLeft(poll.expiresAt)}
        </span>
      </div>

      <p className="poll-q">{poll.question}</p>

      {/* Results only appear once you've voted — seeing the tally first
          anchors the answer and quietly skews a small campus sample. */}
      {hasVoted ? (
        <>
          <div
            className="poll-bar"
            role="img"
            aria-label={`${poll.yesVotes} yes, ${poll.noVotes} no`}
          >
            <span className="yes" style={{ width: `${yesPct}%` }} />
            <span className="no" style={{ width: `${100 - yesPct}%` }} />
          </div>
          <div className="poll-tally">
            <span className="yes">
              YES <b>{yesPct}%</b> · {poll.yesVotes}
            </span>
            <span className="no">
              {poll.noVotes} · <b>{100 - yesPct}%</b> NO
            </span>
          </div>
          <div className="poll-meta" style={{ marginLeft: 0 }}>
            {total} vote{total === 1 ? '' : 's'} · you voted
          </div>
        </>
      ) : (
        <div className="poll-actions">
          <button
            className="btn poll-vote"
            data-side="yes"
            onClick={() => cast('yes')}
            disabled={locked}
          >
            Yes
          </button>
          <button
            className="btn poll-vote"
            data-side="no"
            onClick={() => cast('no')}
            disabled={locked}
          >
            No
          </button>
        </div>
      )}
    </section>
  )
}
