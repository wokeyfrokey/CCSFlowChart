import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

// Engine/controller/parser tests are pure TypeScript; the Milestone-3 UI
// component tests under src/ui/__tests__ need a DOM. jsdom is harmless for
// the pure suites, so it is enabled globally.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/__tests__/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
  },
})
