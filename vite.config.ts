import { createReadStream, existsSync, readdirSync } from 'node:fs'
import { join, normalize } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const DEMO_DIR = join(import.meta.dirname, 'demo-data')
const DEMO_KINDS = ['cc', 'bank']
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1']

/**
 * Dev server only: serves the git-ignored statements in `demo-data/` so the
 * local demo can load a real year without picking 24 files by hand.
 * `GET /__demo/manifest.json` lists them, `GET /__demo/<kind>/<file>` returns one.
 * Only this machine may read them: the dev server is reachable from the local
 * network, and these are real statements.
 */
function localDemoStatements(): Plugin {
  return {
    name: 'local-demo-statements',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__demo', (req, res, next) => {
        if (!LOOPBACK.includes(req.socket.remoteAddress ?? '')) {
          res.statusCode = 403
          res.end()
          return
        }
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
  server: {
    // Other devices on the local network can open the site (a phone on the same Wi-Fi), by address or by `<name>.local`.
    host: true,
    allowedHosts: ['.local'],
    // `/api/*` is served by the Worker; `pnpm dev:worker` runs it on 8787 and accepts this origin only,
    // so a request from a LAN address is presented as coming from it.
    proxy: { '/api': { target: 'http://127.0.0.1:8787', headers: { origin: 'http://localhost:5173' } } },
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'worker/**/*.test.ts'],
  },
})
