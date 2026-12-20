/**
 * Document shapes the client writes. firestore.rules accepts exactly these
 * keys, so a field added here must be added there too (and vice versa).
 *
 * None of these carry a uid or an email: messages, polls, reports and
 * suggestions are identified by handle only. The only places a uid lives are
 * the private `users` doc id and the admin-only `handles` mapping.
 */
import { serverTimestamp, Timestamp, type FieldValue } from 'firebase/firestore'

export const MESSAGE_TTL_MS = 30 * 60 * 1000
export const POLL_TTL_MS = 24 * 60 * 60 * 1000
/** How long a handle stays resolvable for moderators (rules allow 1–8 days). */
export const HANDLE_MAPPING_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface MessageDoc {
  handle: string
  text: string
  timestamp: FieldValue
  expiresAt: Timestamp
  type: 'user'
}

export function messagePayload(handle: string, text: string, now = Date.now()): MessageDoc {
  return {
    handle,
    text,
    timestamp: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(now + MESSAGE_TTL_MS),
    type: 'user'
  }
}

export function pollPayload(creatorHandle: string, question: string, now = Date.now()) {
  return {
    question,
    creatorHandle,
    yesVotes: 0,
    noVotes: 0,
    voters: [] as string[],
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(now + POLL_TTL_MS)
  }
}

export function reportPayload(reporterHandle: string, targetHandle: string) {
  return { targetHandle, reporterHandle, status: 'open' as const, createdAt: serverTimestamp() }
}

export function suggestionPayload(submitterHandle: string, text: string) {
  return { text, submitterHandle, status: 'open' as const, createdAt: serverTimestamp() }
}

/** Rate-limit stamp written to `users/{uid}` in the same batch as a message or poll. */
export function rateStamp(kind: 'lastPost' | 'lastPoll', docId: string) {
  return { [`${kind}At`]: serverTimestamp(), [`${kind}Id`]: docId }
}

/** `handles/{handle}`: who holds a handle, for moderators only. */
export function handleMappingPayload(uid: string, now = Date.now()) {
  return {
    uid,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(now + HANDLE_MAPPING_TTL_MS)
  }
}

/** A first-login profile, minus `handle` (set alongside its mapping). */
export function newProfilePayload(email: string) {
  return {
    email,
    banned: false,
    createdAt: serverTimestamp(),
    lastSeen: serverTimestamp()
  }
}
