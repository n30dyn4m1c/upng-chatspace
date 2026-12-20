import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase'
import { createProfile, rotateHandle } from '../lib/writes'
import { claimFreshHandle } from '../utils/claimHandle'
import { BANNED_TEXT } from '../utils/writeErrors'

export interface UserInfo {
  uid: string
  handle: string
  email: string
}

interface UserContextValue {
  user: UserInfo | null
  /** True when `admins/{uid}` exists. Rules guard the data either way. */
  isAdmin: boolean
  loading: boolean
  error: string | null
  clearError: () => void
  /**
   * Re-read the caller's own profile after the server refuses a write. If an
   * admin has banned the account since login, sign out and say so, and
   * resolve true. Otherwise resolve false and let the caller explain.
   */
  checkBanned: () => Promise<boolean>
}

// Marks the current browser session — cleared on [EXIT] so every fresh
// login gets a brand-new identity, while a mid-chat page refresh keeps it.
// v2: the first load after the security update must rotate, because only a
// rotation writes the `handles` mapping the new rules need before posting.
export const SESSION_KEY = 'chatspace-session-v2'

// Any address on upng.ac.pg or a subdomain (student.upng.ac.pg, staff.upng.ac.pg, ...).
// firestore.rules enforces the same check; this one just fails fast and politely.
const DOMAIN_PATTERN = /@([a-z0-9-]+\.)*upng\.ac\.pg$/

const UserContext = createContext<UserContextValue>({
  user: null,
  isAdmin: false,
  loading: true,
  error: null,
  clearError: () => {},
  checkBanned: async () => false
})

async function fetchIsAdmin(uid: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, 'admins', uid))).exists()
  } catch {
    return false
  }
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Safety: if onAuthStateChanged never fires, stop loading after 4s
    const timeout = setTimeout(() => {
      setLoading(false)
    }, 4000)

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      clearTimeout(timeout)

      setIsAdmin(false)

      if (!firebaseUser) {
        setUser(null)
        setLoading(false)
        return
      }

      const email = firebaseUser.email ?? ''

      // Domain whitelist check — students, staff, any UPNG subdomain
      if (!firebaseUser.emailVerified || !DOMAIN_PATTERN.test(email.toLowerCase())) {
        await signOut(auth).catch(() => {})
        setError('Access denied — sign in with a upng.ac.pg email address.')
        setUser(null)
        setLoading(false)
        return
      }

      const uid = firebaseUser.uid

      try {
        const userRef = doc(db, 'users', uid)
        // A user may read only their own admins doc; a missing doc means no.
        // Read in parallel so it adds no latency to login.
        const [snap, admin] = await Promise.all([getDoc(userRef), fetchIsAdmin(uid)])

        if (snap.exists()) {
          const data = snap.data()

          // Banned check (the rules refuse a banned user's writes regardless)
          if (data.banned === true) {
            await signOut(auth).catch(() => {})
            setError(BANNED_TEXT)
            setUser(null)
            setLoading(false)
            return
          }

          let handle = data.handle as string

          // Handle rotation — fresh identity every new session/login.
          // The marker survives page refreshes but is cleared on [EXIT]
          // and gone when the browser tab/app is closed.
          if (sessionStorage.getItem(SESSION_KEY) === null) {
            try {
              handle = await claimFreshHandle((h) => rotateHandle(db, uid, h), { avoid: handle })
            } catch (err) {
              // Rotation is best-effort — a transient write failure keeps the
              // previous handle rather than blocking entry to the chat
              console.error('Handle rotation failed:', err)
            }
            sessionStorage.setItem(SESSION_KEY, '1')
          } else {
            // Presence stamp — no need to block login on it
            updateDoc(userRef, { lastSeen: serverTimestamp() }).catch(() => {})
          }

          setError(null)
          setIsAdmin(admin)
          setUser({ uid, handle, email })
        } else {
          // First-time user — create profile and handle mapping together
          const handle = await claimFreshHandle((h) => createProfile(db, uid, email, h))
          sessionStorage.setItem(SESSION_KEY, '1')
          setError(null)
          setIsAdmin(admin)
          setUser({ uid, handle, email })
        }
      } catch (err) {
        console.error('Profile error:', err)
        setError('Could not load your profile. Try again in a moment.')
        setUser(null)
      }

      setLoading(false)
    })

    return () => {
      clearTimeout(timeout)
      unsubscribe()
    }
  }, [])

  const uid = user?.uid
  const checkBanned = useCallback(async () => {
    if (!uid) return false
    try {
      const snap = await getDoc(doc(db, 'users', uid))
      if (snap.data()?.banned !== true) return false
    } catch {
      return false
    }
    sessionStorage.removeItem(SESSION_KEY)
    await signOut(auth).catch(() => {})
    setError(BANNED_TEXT)
    return true
  }, [uid])

  const clearError = useCallback(() => setError(null), [])

  return (
    <UserContext.Provider value={{ user, isAdmin, loading, error, clearError, checkBanned }}>
      {children}
    </UserContext.Provider>
  )
}

// The hook lives beside its provider on purpose; fast refresh just reloads this file.
// eslint-disable-next-line react-refresh/only-export-components
export const useUser = () => useContext(UserContext)
export default UserContext
