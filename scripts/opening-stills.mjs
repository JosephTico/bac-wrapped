/**
 * Photographs the five stories of the upload page's opening hand, settled, in the sample year:
 * writes `src/upload/intro/stills/<story>.webp` (288×512, the largest board drawn, at 2×) and
 * `fingerprint.ts` beside them (the sample they were taken of, and each story's palette).
 *
 *   node scripts/opening-stills.mjs
 *
 * Needs: the dev server running (`pnpm dev`, http://localhost:5173; another address as the first
 * argument), Node 22 or later, and Google Chrome (another Chromium: `CHROME=/path/to/it`). Nothing
 * to install: it drives Chrome over its DevTools protocol, and Chrome encodes the WebP.
 *
 * Each still is the story as the page's own preview draws it under reduced motion (its settled
 * picture), at `/?reel=<story>`, a development-only address.
 *
 * Run it again when `stills.test.ts` fails: the sample year changed under the stills. That test
 * cannot see a change of design (a story's layout, a colour, the type): after one, run this too.
 */
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE = (process.argv[2] ?? 'http://localhost:5173').replace(/\/$/, '')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = join(import.meta.dirname, '..', 'src', 'upload', 'intro', 'stills')
/** The hand's order; the same list as `STILL_STORIES` in `stills/print.ts`. */
const STORIES = ['top-merchants', 'big-night', 'cover', 'weekdays', 'travel']
/** The largest board the opening draws is 9rem wide: 144 px, twice over. */
const WIDTH = 288
const QUALITY = 80
/** All five together. */
const BUDGET = 90_000

const profile = await mkdtemp(join(tmpdir(), 'opening-stills-'))
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })

try {
  const socket = new WebSocket(await endpoint(chrome))
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', () => reject(new Error('Chrome did not answer')), { once: true })
  })
  const calls = new Map()
  const waiting = new Map()
  let lastId = 0
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const call = calls.get(message.id)
      calls.delete(message.id)
      if (message.error) call?.reject(new Error(message.error.message))
      else call?.resolve(message.result)
    } else {
      waiting.get(message.method)?.()
      waiting.delete(message.method)
    }
  })
  let sessionId
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++lastId
      calls.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })
  const once = (method) => new Promise((resolve) => waiting.set(method, resolve))
  /** Runs an async expression in the page and returns its value. */
  const ask = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  ;({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }))
  await send('Page.enable')
  // Wide enough for the page's largest preview; reduced motion gives each story's settled picture.
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })

  await mkdir(OUT, { recursive: true })
  const themes = {}
  let total = 0
  for (const story of STORIES) {
    const loaded = once('Page.loadEventFired')
    await send('Page.navigate', { url: `${BASE}/?reel=${story}` })
    await loaded
    const box = await ask(`(async () => {
      const until = Date.now() + 20000
      let face = null
      while (!face && Date.now() < until) {
        face = document.querySelector('.intro-screen [data-story=${JSON.stringify(story)}] .intro-face')
        if (!face) await new Promise((resolve) => setTimeout(resolve, 100))
      }
      if (!face) throw new Error('The preview never showed ${story}. Is this the dev server, and does the sample year have that story?')
      await document.fonts.ready
      // The fitted lines settle a moment after their font is in.
      await new Promise((resolve) => setTimeout(resolve, 800))
      const square = document.createElement('style')
      square.textContent = '.intro-frame, .intro-screen { border-radius: 0 !important; outline: 0 !important; }'
      document.head.append(square)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const { x, y, width, height } = document.querySelector('.intro-screen').getBoundingClientRect()
      return { x, y, width, height, theme: face.dataset.theme }
    })()`)
    const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: QUALITY, clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: WIDTH / box.width } })
    const bytes = Buffer.from(data, 'base64')
    await writeFile(join(OUT, `${story}.webp`), bytes)
    themes[story] = box.theme
    total += bytes.length
    console.log(`${story}.webp  ${bytes.length} B  (${box.theme})`)
  }

  const fingerprint = await ask(`(async () => {
    const [{ stillsFingerprint }, { sampleWrapped }] = await Promise.all([import('/src/upload/intro/stills/print.ts'), import('/src/sample/wrapped.ts')])
    return stillsFingerprint(sampleWrapped)
  })()`)
  await writeFile(
    join(OUT, 'fingerprint.ts'),
    `/** Written by \`node scripts/opening-stills.mjs\` with the stills. Not edited by hand. */\n\n` +
      `/** The sample year the stills were taken of (\`stillsFingerprint\` in \`print.ts\`). */\n` +
      `export const STILLS_FINGERPRINT = '${fingerprint}'\n\n` +
      `/** The palette each story was photographed in: its board's colour until its still is in. */\n` +
      `export const STILL_THEMES = ${JSON.stringify(themes, null, 2).replace(/"/g, "'")} as const\n`,
  )
  console.log(`fingerprint ${fingerprint}; ${total} B in all${total > BUDGET ? `, over the ${BUDGET} B budget: lower QUALITY` : ''}`)
  socket.close()
} finally {
  chrome.kill()
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}

/** Chrome prints where its DevTools listens on stderr. */
function endpoint(process) {
  return new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${CHROME}`)), 15_000)
    process.on('error', () => reject(new Error(`Chrome was not found at ${CHROME}. Set CHROME to a Chromium's path.`)))
    process.stderr.on('data', (chunk) => {
      text += chunk
      const found = /DevTools listening on (ws:\/\/\S+)/.exec(text)
      if (!found) return
      clearTimeout(timer)
      resolve(found[1])
    })
  })
}
