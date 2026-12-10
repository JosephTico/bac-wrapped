import { createReadStream, existsSync, readdirSync } from 'node:fs'
import { join, normalize } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const DEMO_DIR = join(import.meta.dirname, 'demo-data')
/** The folders of each set the page can ask for: BAC's cards and accounts, or the other banks. */
const DEMO_SETS = { bac: ['cc', 'bank'], others: ['bcr', 'promerica', 'davibank', 'davivienda', 'bn', 'credisiman'] }
/** This machine and private-network addresses, IPv4 (also when mapped into IPv6) and IPv6. */
const LOCAL_NETWORK = /^(?:::ffff:)?(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|^::1$|^f[cd][0-9a-f]{2}:|^fe80:/i

/**
 * Dev server only: serves the git-ignored statements in `demo-data/` so the
 * local demo can load a real year without picking 24 files by hand.
 * `GET /__demo/manifest.json?set=bac|others` lists a set, `GET /__demo/<folder>/<file>` returns one.
 * They are real statements, so only this machine and devices on the same private
 * network (a phone on the Wi-Fi) may read them: do not run the dev server on a
 * network you do not trust.
 */
function localDemoStatements(): Plugin {
  return {
    name: 'local-demo-statements',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__demo', (req, res, next) => {
        if (!LOCAL_NETWORK.test(req.socket.remoteAddress ?? '')) {
          res.statusCode = 403
          res.end()
          return
        }
        const [rawPath, query = ''] = (req.url ?? '').split('?')
        const path = decodeURIComponent(rawPath)
        if (path === '/manifest.json') {
          const set = new URLSearchParams(query).get('set') === 'others' ? 'others' : 'bac'
          const files = DEMO_SETS[set].flatMap((kind) => {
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
