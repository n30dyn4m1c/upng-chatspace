import { defineConfig } from 'vitest/config'

// Firestore security rules tests. Run through `npm run test:rules`, which
// wraps this in `firebase emulators:exec` so the emulator is up first.
export default defineConfig({
  test: {
    include: ['tests/rules/**/*.test.ts'],
    environment: 'node',
    // Every file shares one emulator database, so files must not interleave
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000
  }
})
