/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set to "1" to point Auth and Firestore at the local emulator suite. */
  readonly VITE_USE_EMULATORS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
