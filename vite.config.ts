import { createReadStream, existsSync, readdirSync } from 'node:fs'
import { join, normalize } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const DEMO_DIR = join(import.meta.dirname, 'demo-data')
const DEMO_KINDS = ['cc', 'bank']

/**
 * Dev server only: serves the git-ignored statements in `demo-data/` so the
 * local demo can load a real year without picking 24 files by hand.
 * `GET /__demo/manifest.json` lists them, `GET /__demo/<kind>/<file>` returns one.
 */
function localDemoStatements(): Plugin {
  return {
    name: 'local-demo-statements',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__demo', (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0])
        if (path === '/manifest.json') {
          const files = DEMO_KINDS.flatMap((kind) => {
            const dir = join(DEMO_DIR, kind)
            if (!existsSync(dir)) return []
            return readdirSync(dir)
              .filter((name) => name.toLowerCase().endsWith('.pdf'))
              .sort()
              .map((name) => `/__demo/${kind}/${encodeURIComponent(name)}`)
          })
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ files }))
          return
        }
        const file = normalize(join(DEMO_DIR, path))
        if (!file.startsWith(DEMO_DIR) || !file.toLowerCase().endsWith('.pdf') || !existsSync(file)) {
          next()
          return
        }
        res.setHeader('content-type', 'application/pdf')
        createReadStream(file).pipe(res)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localDemoStatements()],
  // `/api/*` is served by the Worker; `pnpm dev:worker` runs it on 8787.
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'worker/**/*.test.ts'],
  },
})
