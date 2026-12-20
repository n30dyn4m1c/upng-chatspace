/** What the user should be told when Firestore refuses a write. */
export type WriteAction = 'message' | 'poll' | 'vote' | 'report' | 'suggest'

/** True when the rules (not the network) rejected the write. */
export function isPermissionDenied(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'permission-denied'
}

export const BANNED_TEXT = 'Access denied — this account has been suspended.'

/**
 * Toast text for a rejected write, once the caller has checked the account
 * isn't banned. Inputs are validated before sending, so a rules rejection of
 * a well-formed write almost always means the rate limit or a lost handle.
 */
export function deniedText(action: WriteAction): string {
  switch (action) {
    case 'message':
      return 'Too fast — wait a moment, then press ↑ to retry'
    case 'poll':
      return 'One poll every 5 minutes — try again shortly'
    case 'vote':
      return 'Vote not accepted — the poll may have closed'
    case 'report':
      return 'Report not accepted — check the handle and try again'
    case 'suggest':
      return 'Suggestion not accepted — keep it under 140 characters'
  }
}

export function networkText(action: WriteAction): string {
  return action === 'message'
    ? 'Not sent — check your connection, then press ↑ to retry'
    : 'Command failed to transmit — check your connection'
}
