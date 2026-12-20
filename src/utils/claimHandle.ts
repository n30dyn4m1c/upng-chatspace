import { generateHandle } from './handle'
import { isPermissionDenied } from './writeErrors'

export const HANDLE_ATTEMPTS = 6

/**
 * Draw handles until one can be claimed.
 *
 * `attempt` writes the claim (profile + `handles` mapping in one batch). The
 * rules refuse a handle that is live for someone else, which surfaces here as
 * permission-denied, so draw again. Any other error (offline, banned…) is
 * not a collision and is rethrown. Resolves with the claimed handle.
 */
export async function claimFreshHandle(
  attempt: (handle: string) => Promise<void>,
  options: { avoid?: string; tries?: number; draw?: () => string } = {}
): Promise<string> {
  const { avoid, tries = HANDLE_ATTEMPTS, draw = generateHandle } = options
  let lastError: unknown = null
  for (let i = 0; i < tries; i++) {
    let handle = draw()
    // A new session should look new: never hand back the current handle
    for (let guard = 0; handle === avoid && guard < 10; guard++) handle = draw()
    try {
      await attempt(handle)
      return handle
    } catch (err) {
      if (!isPermissionDenied(err)) throw err
      lastError = err
    }
  }
  throw lastError ?? new Error('Could not claim a handle')
}
