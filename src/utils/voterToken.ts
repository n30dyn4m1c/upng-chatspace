/**
 * Per-poll voter token: hex SHA-256 of `${uid}/${pollId}`.
 *
 * Polls must stop a second vote, but storing raw uids in a readable doc would
 * let anyone link one person's votes across polls (and back to their messages
 * once uids leak). The token differs for every poll, and the uid behind it is
 * no longer readable by anyone but admins. Firestore rules recompute the same
 * hash with `hashing.sha256`, so a client can't submit someone else's token
 * or a made-up one.
 */
export async function voterToken(uid: string, pollId: string): Promise<string> {
  const data = new TextEncoder().encode(`${uid}/${pollId}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
