import { defineConfig } from 'vitest/config'

// Runs the list-reading lab with Vite's module handling (pdf.js `?url` imports), outside the app's test suite.
export default defineConfig({
  root: `${import.meta.dirname}/../..`,
  test: { include: ['scripts/table-lab/**/*.lab.ts'], testTimeout: 1_200_000 },
})
