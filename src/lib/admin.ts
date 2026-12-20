/**
 * Moderator data access. Every call here is refused by firestore.rules unless
 * the caller has a doc in `admins/`.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
  type Firestore,
  type Timestamp
} from 'firebase/firestore'

export interface OpenReport {
  id: string
  targetHandle: string
  reporterHandle: string
  createdAt: Date | null
}

export interface OpenSuggestion {
  id: string
  text: string
  submitterHandle: string
  createdAt: Date | null
}

/** Who held a handle, if its mapping still exists. */
export interface Identity {
  uid: string
  email: string | null
  banned: boolean
  /** The mapping has expired: the handle may since have passed to someone else. */
  stale: boolean
}

const newestFirst = <T extends { createdAt: Date | null }>(a: T, b: T) =>
  (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)

const toDate = (t: unknown) => (t ? (t as Timestamp).toDate() : null)

export async function loadOpenReports(db: Firestore): Promise<OpenReport[]> {
  const snap = await getDocs(
    query(collection(db, 'reports'), where('status', '==', 'open'), limit(100))
  )
  return snap.docs
    .map((d) => ({
      id: d.id,
      targetHandle: String(d.data().targetHandle ?? ''),
      reporterHandle: String(d.data().reporterHandle ?? ''),
      createdAt: toDate(d.data().createdAt)
    }))
    .sort(newestFirst)
}

export async function loadOpenSuggestions(db: Firestore): Promise<OpenSuggestion[]> {
  const snap = await getDocs(
    query(collection(db, 'suggestions'), where('status', '==', 'open'), limit(100))
  )
  return snap.docs
    .map((d) => ({
      id: d.id,
      text: String(d.data().text ?? ''),
      submitterHandle: String(d.data().submitterHandle ?? ''),
      createdAt: toDate(d.data().createdAt)
    }))
    .sort(newestFirst)
}

/** handle → uid (via `handles`) → email and ban state (via `users`). */
export async function resolveHandle(db: Firestore, handle: string): Promise<Identity | null> {
  const mapping = await getDoc(doc(db, 'handles', handle))
  if (!mapping.exists()) return null
  const { uid, expiresAt } = mapping.data() as { uid: string; expiresAt?: Timestamp }
  const profile = await getDoc(doc(db, 'users', uid))
  return {
    uid,
    email: (profile.data()?.email as string | undefined) ?? null,
    banned: profile.data()?.banned === true,
    stale: expiresAt ? expiresAt.toMillis() < Date.now() : false
  }
}

export function setBanned(db: Firestore, uid: string, banned: boolean) {
  return updateDoc(doc(db, 'users', uid), { banned })
}

export function setStatus(
  db: Firestore,
  collectionName: 'reports' | 'suggestions',
  id: string,
  status: 'open' | 'resolved'
) {
  return updateDoc(doc(db, collectionName, id), { status })
}
