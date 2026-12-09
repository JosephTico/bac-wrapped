/**
 * Films the site's own opening and its preview reel as one 9:16 video for Instagram (1080×1920,
 * 60 frames a second, H.264, with a silent sound track): the opening plays as it does on a phone
 * up to its hand of stories, the cover comes forward out of the hand until it is the whole frame,
 * the reel plays once round from there, and its last story turns away onto an ending card: the
 * wordmark, the site's sentence and its address over the livery.
 *
 *   node scripts/intro-video.mjs [address] [file]
 *
 * The address is the published site unless another is given; the file is
 * `artifacts/video/bac-wrapped-intro.mp4`. Needs Node 22 or later, Google Chrome (another
 * Chromium: `CHROME=/path/to/it`) and `ffmpeg`. Nothing to install: it drives Chrome over its
 * DevTools protocol, as `opening-stills.mjs` does.
 *
 * It is the page, filmed, with these things done to it (`FILM_CSS` and `film` below):
 * - the form and the rest of the page never show: of the page, only its wordmark, its livery
 *   and its preview's board are in the film;
 * - the board is the whole frame from the start, so the opening's hand lands on it there. Only
 *   the cover comes forward, and its picture in the hand is a photograph of the board at that
 *   size, taken first (the site's own is made for a board 9rem wide);
 * - the board's pause button is out of the picture: nobody can press it in a video;
 * - the ending card adds two things that are not on the page as such: the sentence under the
 *   wordmark, read from the page, and the address, in the page's start button with the arrow
 *   it gives a link that leaves it.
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

/** A phone's page, 9:16, and how many pixels each of its points takes: 1080 by 1920. */
const VIEW = { width: 450, height: 800, scale: 2.4 }
const FPS = Number(process.env.FPS ?? 60)
/** How many times slower the page runs while it is filmed. Chrome hands over some fifty frames a second at this size: this many times that is what each second of the video has to choose from. */
const SLOW = Number(process.env.SLOW ?? 5)

/** The cover's way out of the hand to the whole frame, in the video's own ms. Within the opening's own settling (`SETTLE_MS`, 900), which ends the hand. */
const ZOOM = 720
/** A story's turn: `--duration-flip`. The last one turns away onto the ending card. */
const TURN = 550
/** The ending card stands this long. */
const CARD_STANDS = Number(process.env.CARD ?? 10_000)
/**
 * The board's edge and its cream outline end this far outside the picture, in the page's px: nine
 * of the video's pixels on either side, and sixteen above and below, so the board is a whole
 * number of pixels there and 9:16 still.
 */
const OVER = 3.75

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

/** The page's own curves: `--ease-roll` for what travels, `--ease-out` for what arrives. */
const ROLL = 'cubic-bezier(0.65, 0, 0.12, 1)'
const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

/** The film's own rules. `:root` in front of a selector only makes it win over the page's rule for the same thing. */
const FILM_CSS = `
.intro-pause { opacity: 0 !important; }

/* Of the page, only the wordmark is in the film, and it stays where the opening stands it. */
:root .upload :is(.upload-lead, .upload-files, .upload-choices, .upload-actions, .upload-footer) { visibility: hidden; }
:root .upload:is([data-opening='settle'], :not([data-opening])) .upload-wordmark { position: relative; translate: var(--open-x, 0) var(--open-y, 0); scale: var(--open-s, 1); transition: none; }

/* The board is the whole frame (\`forward\`), out of sight until the hand has landed on it. */
.intro-frame { transform-origin: 0 0; transform: translate(var(--film-x, 0), var(--film-y, 0)) scale(var(--film-s, 1)); border-radius: 0; }
:root .upload[data-opening='settle'] .intro { transition: opacity 1ms linear ${ZOOM - 10}ms; }
:root .upload:not([data-opening]) .upload-header { position: relative; z-index: 30; }

/*
 * From the opening to the reel: the cover, the middle of the hand, comes straight forward until it is the
 * whole frame, over the rest of the hand and over the wordmark; it lands on the board, which takes over from
 * it. The rest of the hand stays as it was dealt (the page's rule for a dealt board, said again) and is gone
 * once the cover hides it.
 */
:root .upload[data-opening='settle'] .upload-header { z-index: 1; }
:root .opening-hand[data-phase='settle'] .opening-board {
  opacity: 0;
  translate: calc(-50% + var(--k) * var(--w) * 0.8) calc(-50% + max(var(--k), -1 * var(--k)) * var(--w) * 0.14);
  rotate: calc(var(--k) * 5deg);
  scale: 1;
  transition: opacity 1ms linear ${ZOOM - 40}ms;
}
:root .opening-hand[data-phase='settle'] .opening-board:nth-child(3) {
  border-radius: 0;
  outline-color: transparent;
  translate: calc(-50% + var(--gather-x, 0px)) calc(-50% + var(--gather-y, 0px));
  rotate: 0deg;
  scale: var(--gather-s, 1);
  transition: translate ${ZOOM}ms ${ROLL}, scale ${ZOOM}ms ${ROLL}, border-radius ${ZOOM}ms ${ROLL}, outline-color ${ZOOM}ms ${ROLL}, opacity 150ms linear ${ZOOM}ms;
}

/* The ending card's lines, set behind the board: in the type of the sentence under the wordmark on the page. */
.film-line { position: fixed; z-index: 29; margin: 0; color: var(--color-fg); font-family: var(--font-body); font-weight: var(--weight-strong); line-height: var(--leading-snug); text-wrap: balance; opacity: 0; }
/* The address is in the page's start button, sized by its line. A picture of a button: it does not land as one that has just become ready. */
:root .film-line .button { gap: 0.4em; min-block-size: 0; padding: 0.62em 1.1em; line-height: 1; white-space: nowrap; animation: none; }
:root .film-line .button .icon { inline-size: 0.9em; block-size: 0.9em; stroke-width: 2.6; }

/*
 * The last story turns away as every story does, with no story behind it: the card is what it leaves. The board is gone before
 * the reel would land on its next, and gone by its opacity: a turning face is made visible by the page, whatever holds it.
 */
:root[data-film-end] :is(.intro-frame, .intro-screen, .reel) { background: none !important; outline-color: transparent; }
:root[data-film-end] .reel-face[data-role='next'] { visibility: hidden !important; }
:root[data-film-end] .intro-frame { animation: film-gone 1ms linear ${TURN - 10}ms forwards; }
:root[data-film-end] .film-line { animation: film-line 450ms ${OUT} calc(${TURN - 50}ms + var(--nth) * 140ms) both; }
@keyframes film-gone { to { opacity: 0; visibility: hidden; } }
@keyframes film-line { from { opacity: 0; translate: 0 0.6em; } to { opacity: 1; translate: 0 0; } }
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
    /** The board is the whole frame, and `over` px more on every side. The livery keeps the opening's colours when the page would take them back. */
    forward(over) {
      const box = document.querySelector('.intro-frame').getBoundingClientRect()
      const scale = (innerWidth + 2 * over) / box.width
      root().style.setProperty('--film-x', `${-box.left - over}px`)
      root().style.setProperty('--film-y', `${-box.top - (box.height * scale - innerHeight) / 2}px`)
      root().style.setProperty('--film-s', String(scale))
      const livery = document.querySelector('.livery')
      const keep = () => livery.getAttribute('data-mode') !== 'opening' && livery.setAttribute('data-mode', 'opening')
      new MutationObserver(keep).observe(livery, { attributes: true, attributeFilter: ['data-mode'] })
    },
    /** Ends the opening at once, as a key does. */
    skip: () => dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })),
    /** The reel's own button: stop, or go on. */
    press: () => document.querySelector('.intro-pause').click(),
    /**
     * Behind the board: the ending card's lines, under the wordmark and from its left edge, as the sentence is on the page.
     * The sentence is the page's own. The address stands apart from it, lower, in the page's start button, with the arrow
     * the privacy dialog gives its link to the source code. Returns where everything stands.
     */
    card() {
      const mark = document.querySelector('.upload-wordmark').getBoundingClientRect()
      const main = document.querySelector('main.upload')
      const line = (top, nth, size, ...content) => {
        const element = document.createElement('p')
        element.className = 'film-line'
        element.append(...content)
        element.style.cssText = `left: ${mark.left}px; top: ${top}px; inline-size: ${mark.width}px; font-size: ${mark.width * size}px; --nth: ${nth}`
        main.append(element)
        return element
      }
      const sentence = line(mark.bottom + mark.height * 0.26, 0, 0.076, document.querySelector('.upload-lead').textContent).getBoundingClientRect()
      const button = document.createElement('span')
      button.className = 'button button-primary'
      button.append(host, ...[document.querySelector('.privacy-dialog-links .icon')?.cloneNode(true)].filter(Boolean))
      line(sentence.bottom + mark.height * 0.42, 1, 0.062, button)
      const address = button.getBoundingClientRect()
      return { mark: [mark.top, mark.bottom], sentence: [sentence.top, sentence.bottom], address: [address.top, address.bottom], wide: address.width / mark.width, height: innerHeight }
    },
    /** Once round: when the reel turns back to its first story, that turn is the end. The livery surges, as when the page leads on. */
    endOnceRound(first) {
      const reel = document.querySelector('.reel')
      const watch = new MutationObserver(() => {
        if (!reel.hasAttribute('data-turning') || reel.querySelector('.reel-face[data-role="next"]')?.getAttribute('data-story') !== first) return
        watch.disconnect()
        root().setAttribute('data-film-end', '')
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
  /** What each tab is listening for. */
  const tabs = new Map()
  let lastId = 0
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const call = calls.get(message.id)
      calls.delete(message.id)
      if (message.error) call?.reject(new Error(message.error.message))
      else call?.resolve(message.result)
    } else tabs.get(message.sessionId)?.get(message.method)?.(message.params)
  })
  const call = (method, params, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++lastId
      calls.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })

  /** A tab on the phone's page, slowed, with the film's rules in it. `scale` is how many pixels each of its points takes. */
  async function open(scale = VIEW.scale) {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
    const heard = new Map()
    tabs.set(sessionId, heard)
    const send = (method, params = {}) => call(method, params, sessionId)
    /** Runs an expression in the page and returns its value. */
    const ask = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    }
    await send('Page.enable')
    await send('Animation.enable')
    await send('Emulation.setDeviceMetricsOverride', { width: VIEW.width, height: VIEW.height, deviceScaleFactor: scale, mobile: true })
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${slowClock})(${SLOW});(${film})(${JSON.stringify(FILM_CSS)}, ${JSON.stringify(HOST)})` })
    // CSS animations and transitions, on the same slow clock: now, and again for the document about to load.
    const slowAnimations = () => send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW }).catch(() => {})
    await slowAnimations()
    heard.set('Page.frameNavigated', slowAnimations)
    heard.set('Page.domContentEventFired', slowAnimations)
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
    return { send, ask, heard, until, close: () => call('Target.closeTarget', { targetId }) }
  }

  // First, the cover as the board draws it in the film: the hand's cover is this photograph, so it is as sharp as the board it
  // lands on. Here the board is the page, drawn with as many pixels as the film's board has, margins included: the same picture
  // pixel for pixel, so nothing is seen when the board takes over.
  let cover
  {
    const tab = await open((VIEW.scale * (VIEW.width + 2 * OVER)) / VIEW.width)
    await tab.send('Page.navigate', { url: ADDRESS })
    await tab.until('its opening', (now) => now.opening === 'stage', 20)
    await tab.ask(`window.__film.forward(0); window.__film.skip()`)
    await tab.until('its stories', (now) => now.opening === 'over' && now.story !== null, 20)
    await tab.ask(`window.__film.press(); document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))`)
    cover = (await tab.send('Page.captureScreenshot', { format: 'png' })).data
    await tab.close()
    console.log('          the cover is photographed at the whole frame')
  }

  const tab = await open()
  const { send, ask, heard, until } = tab
  // The cover's picture is asked for anew, and answered with the photograph.
  let answered = 0
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })
  heard.set('Fetch.requestPaused', ({ requestId }) => {
    answered += 1
    void send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'image/png' }], body: cover })
  })
  await send('Fetch.enable', { patterns: [{ urlPattern: '*cover*.webp*' }] })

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
  const say = (now, text) => console.log(`${(now / 1000).toFixed(2).padStart(6)} s  ${text}`)

  const staged = await until('its opening', (now) => now.opening === 'stage', 20)
  await ask(`window.__film.forward(${OVER})`)
  say(staged.now, 'the opening is on')
  const settling = await until('the end of its stage', (now) => now.opening !== 'stage')
  say(settling.now, 'the cover comes forward out of the hand')
  if (answered === 0) throw new Error('The hand never asked for its cover: its picture is no longer named `cover….webp`.')
  const formed = await until('the end of its opening', (now) => now.opening === 'over')
  say(formed.now, 'the board has taken over')
  const first = (await until('its stories', (now) => now.story !== null, 20)).story
  const card = await ask('window.__film.card()')
  const share = (pair) => pair.map((y) => `${Math.round((y / card.height) * 100)}%`).join(' to ')
  console.log(`          the ending card is set behind it: wordmark ${share(card.mark)} of the height, sentence ${share(card.sentence)}, address ${share(card.address)}`)
  await ask(`window.__film.endOnceRound(${JSON.stringify(first)})`)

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
  // Behind the card the reel has landed on its next story: it stops there.
  await until('the last turn', (now) => now.now >= ended + TURN + 150)
  await ask('window.__film.press()')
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
