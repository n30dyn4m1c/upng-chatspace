interface Props {
  signals: number
  people: number
  /** ms until the oldest live message expires, or null when the feed is empty */
  nextFadeMs: number | null
  online: boolean
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`
}

/**
 * Deterministic bar heights for the activity equalizer.
 *
 * Random heights would jitter meaninglessly on every render; these are a fixed
 * shape scaled by how busy the channel actually is, so the display is honest —
 * a quiet channel shows a flat line and a busy one fills up.
 */
const SHAPE = [0.45, 0.85, 0.6, 1, 0.7]

function bars(signals: number): number[] {
  const load = Math.min(1, signals / 40)
  return SHAPE.map((s) => 12 + s * load * 88)
}

/**
 * The channel's vital signs.
 *
 * The old pulse bar packed all of this into one line of ASCII that read as
 * decoration. Split into labelled stats, the same data becomes the reason to
 * stay: how much is being said, how many people are here, and how long until
 * the oldest thing on screen is gone forever.
 */
export default function StatusRail({ signals, people, nextFadeMs, online }: Props) {
  const urgent = nextFadeMs !== null && nextFadeMs < 60_000

  return (
    <div className="rail">
      <div className="rail-stat" title="Live messages in the channel">
        <div className="eq" aria-hidden="true">
          {bars(signals).map((h, i) => (
            <i key={i} style={{ height: `${h}%` }} />
          ))}
        </div>
        <b>{signals}</b> live
      </div>

      <div className="rail-stat" data-optional="true" title="Distinct handles currently speaking">
        <b>{people}</b> here
      </div>

      <div
        className="rail-stat"
        data-urgent={urgent}
        style={{ marginLeft: 'auto' }}
        title="Time until the oldest message on screen is deleted"
      >
        next fade <b>{nextFadeMs === null ? '--:--' : formatCountdown(nextFadeMs)}</b>
      </div>

      <div className="rail-stat" title={online ? 'Connected' : 'Reconnecting'}>
        <span className="livedot" data-state={online ? 'on' : 'off'} />
        <span className="sr-only">{online ? 'Connected' : 'Reconnecting'}</span>
      </div>
    </div>
  )
}
