import { defineConfig } from 'vitest/config'

// Unit and component tests. Rules tests live in tests/rules and need the
// emulator, so they have their own config (vitest.rules.config.ts).
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/unit/**/*.test.ts'],
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts']
  }
})
