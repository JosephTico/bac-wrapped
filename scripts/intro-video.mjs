/**
 * Films the site's own opening and its preview reel as one 9:16 video for Instagram (1080×1920,
 * H.264, with a silent sound track): the opening plays as it does on a phone, the preview's board
 * then comes forward until it fills the frame, its stories play once round, and the last one
 * turns away onto an ending card: the wordmark and the site's address over the livery.
 *
 *   node scripts/intro-video.mjs [address] [file]
 *
 * The address is the published site unless another is given; the file is
 * `artifacts/video/bac-wrapped-intro.mp4`. Needs Node 22 or later, Google Chrome (another
 * Chromium: `CHROME=/path/to/it`) and `ffmpeg`. Nothing to install: it drives Chrome over its
 * DevTools protocol, as `opening-stills.mjs` does.
 *
 * It is the page, filmed, with these things done to it (`FILM_CSS` and `film` below):
 * - the board's pause button is out of the picture: nobody can press it in a video;
 * - the reel is held on its cover while the board comes forward, by a transform;
 * - the ending card is the page's own wordmark where the opening stands it, its livery in the
 *   opening's colours, and one line that is not on the page: the address.
 *
 * The page runs `SLOW` times slower than written while it is filmed, its clock and its CSS
 * animations alike, and the video takes one frame for each of its own from what Chrome drew.
 * So every frame of the video is one the page really drew, and a slow moment of the machine
 * (the stories' code arriving, a story mounting) is not seen.
 */
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const ADDRESS = process.argv[2] ?? 'https://bacwrapped.josvar.com/'
const FILE = resolve(process.argv[3] ?? join(ROOT, 'artifacts', 'video', 'bac-wrapped-intro.mp4'))
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
/** The address the ending card prints: the one the share posters print. */
const HOST = /SITE_HOST = '([^']+)'/.exec(await readFile(join(ROOT, 'src', 'site.ts'), 'utf8'))?.[1]
if (!HOST) throw new Error('`SITE_HOST` was not found in src/site.ts.')

/** A phone's page, 9:16, and how many pixels each of its points takes: 1080 by 1920. Narrower than 30rem, so the page is laid out as on a phone. */
const VIEW = { width: 450, height: 800, scale: 2.4 }
/** Instagram plays 30 frames a second. */
const FPS = Number(process.env.FPS ?? 30)
/** How many times slower the page runs while it is filmed. Chrome hands over some fifty frames a second at this size: this many times that is what each second of the video has to choose from. */
const SLOW = Number(process.env.SLOW ?? 4)

/** The page stands this long once it has formed, before the board comes forward. In the video's own ms, as all of these. */
const PAGE_RESTS = 900
/** The board's way forward. */
const ZOOM = 900
/** The cover fills the frame for a moment before the reel goes on (which then waits its own second). */
const COVER_RESTS = 150
/** A story's turn: `--duration-flip`. The last one turns away onto the ending card. */
const TURN = 550
/** The ending card stands this long. */
const CARD_STANDS = Number(process.env.CARD ?? 10_000)

/**
 * Runs first in the page: its clock, timers and frames run `slow` times slower. CSS animations are
 * slowed from outside, by the same number. Paint times are read by the opening to tell how late
 * its code is, so they are on the same clock.
 */
function slowClock(slow) {
  const real = Performance.prototype.now
  const now = () => real.call(performance) / slow
  Performance.prototype.now = now
  Date.now = () => performance.timeOrigin + now()
  const { setTimeout: later, setInterval: every, requestAnimationFrame: frame } = window
  window.setTimeout = (task, ms = 0, ...rest) => later(task, ms * slow, ...rest)
  window.setInterval = (task, ms = 0, ...rest) => every(task, ms * slow, ...rest)
  window.requestAnimationFrame = (task) => frame((time) => task(time / slow))
  for (const name of ['getEntries', 'getEntriesByName', 'getEntriesByType']) {
    const entries = Performance.prototype[name]
    Performance.prototype[name] = function (...query) {
      return entries.apply(this, query).map((entry) => ({ name: entry.name, entryType: entry.entryType, startTime: entry.startTime / slow, duration: entry.duration / slow }))
    }
  }
}

/** The film's own rules. The curves are the page's: `--ease-roll` for the board, `--ease-out` for the address. */
const FILM_CSS = `
.intro-pause { opacity: 0 !important; }

/* The board comes forward: over the form, until it is the whole frame. */
:root[data-film-front] .upload-header { position: relative; z-index: 30; }
.intro-frame { transform-origin: 0 0; transition: transform ${ZOOM}ms cubic-bezier(0.65, 0, 0.12, 1), border-radius ${ZOOM}ms cubic-bezier(0.65, 0, 0.12, 1); }
:root[data-film='reel'] .intro-frame { transform: translate(var(--film-x), var(--film-y)) scale(var(--film-s)); border-radius: 0; }

/* Behind it the ending card is set: the wordmark where the opening stands it, the address under it, and nothing else of the page. */
:root[data-film-card] .upload :is(.upload-lead, .upload-files, .upload-choices, .upload-actions, .upload-footer) { visibility: hidden; }
:root[data-film-card] .upload .upload-wordmark { position: relative; translate: var(--open-x, 0) var(--open-y, 0); scale: var(--open-s, 1); }
.film-address { position: fixed; z-index: 29; inset-inline: 0; margin: 0; color: var(--color-fg); font-family: var(--font-body); font-weight: var(--weight-strong); line-height: 1; text-align: center; white-space: nowrap; opacity: 0; }

/* The last story turns away as every story does, with no story behind it: the card is what it leaves. The board is gone before the reel would land on its next. */
:root[data-film-end] :is(.intro-frame, .intro-screen, .reel) { background: none !important; outline-color: transparent; }
:root[data-film-end] .reel-face[data-role='next'] { visibility: hidden !important; }
:root[data-film-end] .intro-frame { animation: film-gone 1ms linear ${TURN - 10}ms forwards; }
:root[data-film-end] .film-address { animation: film-address 450ms cubic-bezier(0.23, 1, 0.32, 1) ${TURN - 50}ms both; }
@keyframes film-gone { to { visibility: hidden; } }
@keyframes film-address { from { opacity: 0; translate: 0 0.6em; } to { opacity: 1; translate: 0 0; } }
`

/** Runs first in the page, after the clock: the film's rules, and what the script asks of the page. */
function film(css, host) {
  addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
  })
  // This runs before the document has a root.
  const root = () => document.documentElement
  window.__film = {
    /** When the last story began to turn away, on the page's clock. */
    endedAt: null,
    /** Where the page is: its opening's phase, the story on the board, and whether the board is turning. */
    state() {
      const main = document.querySelector('main.upload')
      const reel = document.querySelector('.reel')
      return {
        now: performance.now(),
        opening: main ? (main.getAttribute('data-opening') ?? 'over') : 'none',
        story: reel?.querySelector('.reel-face[data-role="current"]')?.getAttribute('data-story') ?? null,
        turning: reel?.hasAttribute('data-turning') ?? false,
        endedAt: window.__film.endedAt,
      }
    },
    /** The reel's own button: stop, or go on. */
    press: () => document.querySelector('.intro-pause').click(),
    /** The board comes forward until it is the whole frame, and a hair more: its edge and its cream outline end outside the picture. */
    forward() {
      const box = document.querySelector('.intro-frame').getBoundingClientRect()
      const over = 1.5
      const scale = (innerWidth + 2 * over) / box.width
      root().style.setProperty('--film-x', `${-box.left - over}px`)
      root().style.setProperty('--film-y', `${-box.top - (box.height * scale - innerHeight) / 2}px`)
      root().style.setProperty('--film-s', String(scale))
      root().setAttribute('data-film-front', '')
      root().setAttribute('data-film', 'reel')
    },
    /** Behind the board, now the whole frame: the ending card. Returns where the wordmark stands. */
    card() {
      root().setAttribute('data-film-card', '')
      const mark = document.querySelector('.upload-wordmark').getBoundingClientRect()
      const line = document.createElement('p')
      line.className = 'film-address'
      const words = document.createElement('span')
      words.textContent = host
      line.append(words)
      // Under the wordmark, in the type of the sentence that stands there on the page, and four fifths as wide: measured, then sized.
      line.style.fontSize = '100px'
      line.style.top = `${mark.bottom + mark.height * 0.2}px`
      document.querySelector('main.upload').append(line)
      line.style.fontSize = `${(100 * mark.width * 0.8) / words.getBoundingClientRect().width}px`
      return { left: mark.left, top: mark.top, width: mark.width, height: mark.height }
    },
    /** Once round: when the reel turns back to its first story, that turn is the end. The livery takes the opening's colours and surges, as when the page leads on. */
    endOnceRound(first) {
      const reel = document.querySelector('.reel')
      const watch = new MutationObserver(() => {
        if (!reel.hasAttribute('data-turning') || reel.querySelector('.reel-face[data-role="next"]')?.getAttribute('data-story') !== first) return
        watch.disconnect()
        root().setAttribute('data-film-end', '')
        document.querySelector('.livery')?.setAttribute('data-mode', 'opening')
        dispatchEvent(new CustomEvent('livery:kick', { detail: { x: null } }))
        window.__film.endedAt = performance.now()
      })
      watch.observe(reel, { attributes: true, attributeFilter: ['data-turning'] })
    },
  }
}

const work = await mkdtemp(join(tmpdir(), 'intro-video-'))
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${join(work, 'profile')}`,
    '--no-first-run',
    '--hide-scrollbars',
    `--window-size=${VIEW.width},${VIEW.height}`,
    // Without it Chrome hands frames over at the page's size in points, whatever the viewport says.
    `--force-device-scale-factor=${VIEW.scale}`,
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

try {
  const socket = new WebSocket(await endpoint(chrome))
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', () => reject(new Error('Chrome did not answer')), { once: true })
  })
  const calls = new Map()
  const heard = new Map()
  let lastId = 0
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const call = calls.get(message.id)
      calls.delete(message.id)
      if (message.error) call?.reject(new Error(message.error.message))
      else call?.resolve(message.result)
    } else heard.get(message.method)?.(message.params)
  })
  let sessionId
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++lastId
      calls.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })
  /** Runs an expression in the page and returns its value. */
  const ask = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  ;({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }))
  await send('Page.enable')
  await send('Animation.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: VIEW.width, height: VIEW.height, deviceScaleFactor: VIEW.scale, mobile: true })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${slowClock})(${SLOW});(${film})(${JSON.stringify(FILM_CSS)}, ${JSON.stringify(HOST)})` })
  // CSS animations and transitions, on the same slow clock: now, and again for the document about to load.
  const slowAnimations = () => send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW }).catch(() => {})
  await slowAnimations()
  heard.set('Page.frameNavigated', slowAnimations)
  heard.set('Page.domContentEventFired', slowAnimations)

  // Every frame Chrome draws, with the moment it was shown.
  const frames = []
  const written = []
  const shots = join(work, 'shots')
  await mkdir(shots)
  heard.set('Page.screencastFrame', ({ data, metadata, sessionId: frame }) => {
    void send('Page.screencastFrameAck', { sessionId: frame }).catch(() => {})
    const file = join(shots, `${String(frames.length).padStart(6, '0')}.png`)
    frames.push({ shown: metadata.timestamp * 1000, file })
    written.push(writeFile(file, Buffer.from(data, 'base64')))
  })
  await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })

  await send('Page.navigate', { url: ADDRESS })
  const began = Date.now()
  const state = () => ask('window.__film?.state() ?? null')
  /** Asks the page until `test` holds, and returns what it then said. `seconds` are the video's. */
  const until = async (what, test, seconds = 30) => {
    const limit = Date.now() + seconds * 1000 * SLOW
    for (;;) {
      const now = await state()
      if (now && test(now)) return now
      if (Date.now() > limit) throw new Error(`The page never got to: ${what}. It said ${JSON.stringify(now)}`)
      await sleep(20)
    }
  }
  /** Waits `ms` of the video's time. */
  const rest = (ms) => sleep(ms * SLOW)
  const say = (now, text) => console.log(`${(now / 1000).toFixed(2).padStart(6)} s  ${text}`)

  const staged = await until('its opening', (now) => now.opening === 'stage', 20)
  say(staged.now, 'the opening is on')
  const formed = await until('the end of its opening', (now) => now.opening === 'over')
  say(formed.now, 'the page has formed')
  // The reel waits on its cover while the board comes forward: a second is all it would stand there by itself.
  await ask('window.__film.press()')
  const first = (await until('its stories', (now) => now.story !== null, 20)).story
  await rest(PAGE_RESTS)
  await ask('window.__film.forward()')
  say((await state()).now, 'the board comes forward')
  await rest(ZOOM + COVER_RESTS)
  const mark = await ask('window.__film.card()')
  console.log(`          the ending card is set behind it: the wordmark at ${Math.round(mark.left)}, ${Math.round(mark.top)}, ${Math.round(mark.width)} by ${Math.round(mark.height)}`)
  await ask(`window.__film.endOnceRound(${JSON.stringify(first)})`)
  await ask('window.__film.press()')
  say((await state()).now, `the reel goes on from ${first}`)

  // Once round: every story after the first, then the turn that ends it.
  let last = { story: first, turning: false }
  let stories = 1
  let ended
  for (;;) {
    const now = await until('its next move', (next) => next.endedAt !== null || next.story !== last.story || next.turning !== last.turning)
    if (now.endedAt !== null) {
      ended = now.endedAt
      break
    }
    if (now.story !== last.story) {
      stories += 1
      say(now.now, now.story)
    } else if (now.turning) say(now.now, '  turns')
    last = now
  }
  say(ended, `${last.story} turns away onto the ending card; ${stories} stories`)
  const end = ended + TURN + CARD_STANDS
  await until('the end', (now) => now.now >= end, (TURN + CARD_STANDS) / 1000 + 5)
  say(end, 'the end')

  const origin = await ask('performance.timeOrigin')
  const painted = await ask(`performance.getEntriesByName('first-paint')[0]?.startTime ?? 0`)
  await send('Page.stopScreencast')
  await Promise.all(written)
  socket.close()

  // The video's frames: for each, the last one Chrome had shown by then.
  const drawn = frames.map((frame) => ({ at: (frame.shown - origin) / SLOW, file: frame.file })).filter((frame) => frame.at >= painted - 1)
  drawn.sort((a, b) => a.at - b.at)
  if (drawn.length === 0) throw new Error('Chrome handed over no frames.')
  const start = drawn[0].at
  const count = Math.floor(((end - start) / 1000) * FPS)
  const sequence = join(work, 'sequence')
  await mkdir(sequence)
  let index = 0
  for (let frame = 0; frame < count; frame++) {
    const at = start + (frame * 1000) / FPS
    while (index + 1 < drawn.length && drawn[index + 1].at <= at + 0.5) index += 1
    await symlink(drawn[index].file, join(sequence, `${String(frame).padStart(6, '0')}.png`))
  }
  const seconds = (Date.now() - began) / 1000
  console.log(`${drawn.length} frames in ${seconds.toFixed(0)} s: ${((drawn.length / seconds) * SLOW).toFixed(0)} for each second of the video, which takes ${FPS}`)

  await mkdir(dirname(FILE), { recursive: true })
  await run(FFMPEG, [
    '-y', '-loglevel', 'error',
    '-framerate', String(FPS), '-i', join(sequence, '%06d.png'),
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-shortest',
    '-vf', `scale=${VIEW.width * VIEW.scale}:${VIEW.height * VIEW.scale}:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '15',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart',
    FILE,
  ])
  console.log(`${FILE}  ${(count / FPS).toFixed(1)} s at ${FPS} frames a second`)
} finally {
  chrome.kill()
  if (!process.env.KEEP) await rm(work, { recursive: true, force: true }).catch(() => {})
  else console.log(`kept ${work}`)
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

/** Runs a program to its end. */
function run(program, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { stdio: ['ignore', 'inherit', 'inherit'] })
    child.on('error', () => reject(new Error(`${program} was not found.`)))
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${program} ended with ${code}`))))
  })
}
