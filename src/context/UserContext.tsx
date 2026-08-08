import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from 'firebase/firestore'
import { auth, db } from '../firebase'

export interface UserInfo {
  uid: string
  handle: string
  email: string
}

interface UserContextValue {
  user: UserInfo | null
  loading: boolean
  error: string | null
  clearError: () => void
}

const ADJECTIVES = [
  'Silent', 'Swift', 'Ghost', 'Feral', 'Lone', 'Dark', 'Wild', 'Hidden', 'Quiet', 'Bright',
  'Neon', 'Static', 'Rogue', 'Echo', 'Midnight', 'Electric', 'Solar', 'Shadow'
]
const ANIMALS = [
  'Kapul', 'Muruk', 'Magani', 'Pisin', 'Torosel', 'Rokrok', 'Kindam', 'Pukpuk', 'Sinek',
  'Kumul', 'Guria', 'Taragau'
]

// Marks the current browser session — cleared on [EXIT] so every fresh
// login gets a brand-new identity, while a mid-chat page refresh keeps it.
export const SESSION_KEY = 'chatspace-session'

// Any address on upng.ac.pg or a subdomain (student.upng.ac.pg, staff.upng.ac.pg, ...)
const DOMAIN_PATTERN = /@([a-z0-9-]+\.)*upng\.ac\.pg$/

function generateHandle(): string {
  const adj    = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)]
  const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)]
  const num    = Math.floor(Math.random() * 90) + 10
  return `${adj}_${animal}_${num}`
}

const UserContext = createContext<UserContextValue>({
  user: null,
  loading: true,
  error: null,
  clearError: () => {}
})

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser]       = useState<UserInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState<string | null>(null)

  useEffect(() => {
    // Safety: if onAuthStateChanged never fires, stop loading after 4s
    const timeout = setTimeout(() => {
      setLoading(false)
    }, 4000)

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      clearTimeout(timeout)

      if (!firebaseUser) {
        setUser(null)
        setLoading(false)
        return
      }

      const email = firebaseUser.email ?? ''

      // Domain whitelist check — students, staff, any UPNG subdomain
      if (!DOMAIN_PATTERN.test(email.toLowerCase())) {
        await signOut(auth).catch(() => {})
        setError('Access denied — sign in with a upng.ac.pg email address.')
        setUser(null)
        setLoading(false)
        return
      }

      try {
        const userRef = doc(db, 'users', firebaseUser.uid)
        const snap    = await getDoc(userRef)

        if (snap.exists()) {
          const data = snap.data()

          // Banned check
          if (data.banned === true) {
            await signOut(auth).catch(() => {})
            setError('Access denied — this account has been suspended.')
            setUser(null)
            setLoading(false)
            return
          }

          let handle = data.handle as string

          // Handle rotation — fresh identity every new session/login.
          // The marker survives page refreshes but is cleared on [EXIT]
          // and gone when the browser tab/app is closed.
          if (sessionStorage.getItem(SESSION_KEY) === null) {
            const fresh = generateHandle()
            try {
              await updateDoc(userRef, { handle: fresh, lastSeen: serverTimestamp() })
              handle = fresh
            } catch {
              // Rotation is best-effort — a transient write failure keeps the
              // previous handle rather than blocking entry to the chat
            }
            sessionStorage.setItem(SESSION_KEY, '1')
          } else {
            // Presence stamp — no need to block login on it
            updateDoc(userRef, { lastSeen: serverTimestamp() }).catch(() => {})
          }

          setError(null)
          setUser({ uid: firebaseUser.uid, handle, email })
        } else {
          // First-time user — create profile
          const handle = generateHandle()
          await setDoc(userRef, {
            handle,
            email,
            createdAt: serverTimestamp(),
            lastSeen:  serverTimestamp(),
            banned:    false
          })
          sessionStorage.setItem(SESSION_KEY, '1')
          setError(null)
          setUser({ uid: firebaseUser.uid, handle, email })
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

  return (
    <UserContext.Provider value={{ user, loading, error, clearError: () => setError(null) }}>
      {children}
    </UserContext.Provider>
  )
}

export const useUser = () => useContext(UserContext)
export default UserContext
