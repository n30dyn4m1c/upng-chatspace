import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyB8XvISguety_zD7vscfKdd5nqCDa6Hyg8',
  authDomain: 'upng-chatspace.firebaseapp.com',
  projectId: 'upng-chatspace',
  storageBucket: 'upng-chatspace.firebasestorage.app',
  messagingSenderId: '569892735853',
  appId: '1:569892735853:web:74a32f97efca6e521fa864'
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)

// Local development only: `VITE_USE_EMULATORS=1 npm run dev` talks to the
// emulator suite from `firebase emulators:start` instead of the live project.
// Production builds never set the flag, so this branch is dead code there.
if (import.meta.env.VITE_USE_EMULATORS === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
