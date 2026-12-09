import { defineConfig } from 'vitest/config'

// Runs the ground-truth dump with Vite's module handling (pdf.js `?url` imports), outside the app's test suite.
export default defineConfig({
  root: `${import.meta.dirname}/../..`,
  test: { include: ['scripts/compat-lab/**/*.test.ts', 'scripts/compat-lab/**/*.lab.ts'], testTimeout: 600_000 },
})
