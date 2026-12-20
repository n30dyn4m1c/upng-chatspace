/**
 * Every write the client makes, in the batched shapes firestore.rules expects.
 */
import {
  arrayUnion,
  collection,
  doc,
  increment,
  runTransaction,
  serverTimestamp,
  writeBatch,
  addDoc,
  type Firestore
} from 'firebase/firestore'
import {
  handleMappingPayload,
  messagePayload,
  newProfilePayload,
  pollPayload,
  rateStamp,
  reportPayload,
  suggestionPayload
} from '../utils/payloads'
import { voterToken } from '../utils/voterToken'

/** Message + rate-limit stamp on the author's profile, atomically. */
export async function postMessage(db: Firestore, uid: string, handle: string, text: string) {
  const ref = doc(collection(db, 'messages'))
  const batch = writeBatch(db)
  batch.set(ref, messagePayload(handle, text))
  batch.update(doc(db, 'users', uid), rateStamp('lastPost', ref.id))
  await batch.commit()
}

/** Poll + poll stamp, atomically. */
export async function createPoll(db: Firestore, uid: string, handle: string, question: string) {
  const ref = doc(collection(db, 'polls'))
  const batch = writeBatch(db)
  batch.set(ref, pollPayload(handle, question))
  batch.update(doc(db, 'users', uid), rateStamp('lastPoll', ref.id))
  await batch.commit()
}

export class AlreadyVotedError extends Error {
  constructor() {
    super('ALREADY_VOTED')
  }
}

/** One vote: +1 on one side and the caller's per-poll token, once. */
export async function vote(db: Firestore, uid: string, pollId: string, choice: 'yes' | 'no') {
  const token = await voterToken(uid, pollId)
  const ref = doc(db, 'polls', pollId)
  await runTransaction(db, async (tx) => {
    const fresh = await tx.get(ref)
    if (!fresh.exists()) throw new Error('POLL_GONE')
    const voters: string[] = fresh.data().voters ?? []
    if (voters.includes(token)) throw new AlreadyVotedError()
    tx.update(ref, {
      [choice === 'yes' ? 'yesVotes' : 'noVotes']: increment(1),
      voters: arrayUnion(token)
    })
  })
}

export function fileReport(db: Firestore, reporterHandle: string, targetHandle: string) {
  return addDoc(collection(db, 'reports'), reportPayload(reporterHandle, targetHandle))
}

export function fileSuggestion(db: Firestore, submitterHandle: string, text: string) {
  return addDoc(collection(db, 'suggestions'), suggestionPayload(submitterHandle, text))
}

/** New session identity: handle mapping + profile handle, atomically. */
export async function rotateHandle(db: Firestore, uid: string, handle: string) {
  const batch = writeBatch(db)
  batch.set(doc(db, 'handles', handle), handleMappingPayload(uid))
  batch.update(doc(db, 'users', uid), { handle, lastSeen: serverTimestamp() })
  await batch.commit()
}

/** First login: profile + handle mapping, atomically. */
export async function createProfile(db: Firestore, uid: string, email: string, handle: string) {
  const batch = writeBatch(db)
  batch.set(doc(db, 'handles', handle), handleMappingPayload(uid))
  batch.set(doc(db, 'users', uid), { ...newProfilePayload(email), handle })
  await batch.commit()
}
