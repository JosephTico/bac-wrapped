import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Livery } from './app/Livery'
import type { PipelineOptions } from './app/pipeline'
import { describePage, isPlayerEntry, pushPlayerEntry, readRoute, ROUTE_EVENT } from './app/route'
import { changeScreen } from './app/transition'
import { usePipeline } from './app/usePipeline'
import { listMarks, readForcedMarks } from './app/bank-mark'
import { Working } from './app/Working'
import type { WrappedData } from './insights/types'
// The pure module, not the parser's index: that one brings pdf.js into the first paint.
import { listCardholders } from './parser/cardholders'
import type { Player as PlayerComponent } from './player/Player'
import type { StoryId } from './stories/ids'
import type { PrivacyPage as PrivacyPageComponent } from './privacy/PrivacyPage'
import { cue, startSound } from './sound'
import { excludedAmong, setIncluded } from './upload/cardholders'
import { loadDemoStatements, readDemoLink } from './upload/demo'
import { hasAiRead, readingProgress, readStatements } from './upload/files'
import { useOpeningPhase } from './upload/intro/opening'
import { UploadPage } from './upload/UploadPage'
import { useStatementFiles } from './upload/useStatementFiles'
import './app/app.css'

let playerModule: Promise<{ Player: typeof PlayerComponent }> | undefined
// Code-split on purpose: GSAP and the stories load only when a Wrapped is about to play.
const loadPlayer = () => (playerModule ??= import('./player/Player'))

let privacyModule: Promise<{ PrivacyPage: typeof PrivacyPageComponent }> | undefined
// Code-split on purpose: the policy is a long text the home page does not pay for.
const loadPrivacy = () => (privacyModule ??= import('./privacy/PrivacyPage'))

/** How long the finished working screen stays after its arrival has played out: time for the last stop to tick before it rolls away. */
const WORKING_HOLD_MS = 500

// Development: `?slow=1` stretches every screen transition eight times, to look at its frames.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('slow')) {
  document.documentElement.style.setProperty('--slow', '8')
}

/** Where the player opens. Only the development deep links set these. */
interface Entry {
  story?: StoryId
  paused?: boolean
}

type Screen =
  | { name: 'upload' }
  | { name: 'working' }
  | ({ name: 'playing'; Player: typeof PlayerComponent; data: WrappedData; sample: boolean } & Entry)
  /** The policy's URL was loaded and its page is on the way. */
  | { name: 'opening' }
  | { name: 'privacy'; Page: typeof PrivacyPageComponent; arrived: boolean }

export default function App() {
  const [link] = useState(() => (import.meta.env.DEV ? readDemoLink(location.search) : null))
  const [screen, setScreen] = useState<Screen>(() => (readRoute(location.pathname) === 'privacy' ? { name: 'opening' } : { name: 'upload' }))
  const [ai, setAi] = useState(link?.demo === 'local' ? link.ai : true)
  /** The last Wrapped built, kept so closing the player does not lose it. */
  const [wrapped, setWrapped] = useState<WrappedData | null>(null)
  const files = useStatementFiles()

  // A statement read with AI keeps personalisation on (the owner's rule). The person's own choice is kept, and comes back with the choice.
  const aiLocked = hasAiRead(files.entries)
  const personalised = ai || aiLocked
  const pipeline = usePipeline()

  // Whose card purchases stay out. Adjusted while rendering, so a person whose files were removed is forgotten at once.
  const cardholders = useMemo(() => listCardholders(readStatements(files.entries)), [files.entries])
  const [excludedKeys, setExcludedKeys] = useState<readonly string[]>([])
  const excluded = excludedAmong(excludedKeys, cardholders)
  if (excluded !== excludedKeys) setExcludedKeys(excluded)

  // The wordmark follows the banks of the statements read so far.
  const [forcedMarks] = useState(() => (import.meta.env.DEV ? readForcedMarks(location.search) : null))
  const banks = useMemo(() => forcedMarks ?? listMarks(readStatements(files.entries)), [forcedMarks, files.entries])

  // One screen change at a time is asked for: a press while one is under way starts nothing.
  const busy = useRef(false)

  // Sound for the whole app: one listener at the root, undone with it.
  useEffect(() => startSound(), [])

  // The first frame drawn by `index.html` gives way to the app, in the same frame the app first shows.
  useLayoutEffect(() => document.getElementById('opening-cover')?.remove(), [])
  const opening = useOpeningPhase()

  async function play(data: WrappedData, sample: boolean, entry: Entry = {}) {
    const { Player } = await loadPlayer()
    await changeScreen('board', () => setScreen({ name: 'playing', Player, data, sample, ...entry }))
    pushPlayerEntry()
  }

  async function start(options: PipelineOptions, entry?: Entry) {
    if (busy.current) return
    busy.current = true
    // The work starts on the press; the transition only shows it. The result then waits for the stage.
    const shown = changeScreen('start', () => setScreen({ name: 'working' }))
    const hold = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : WORKING_HOLD_MS
    try {
      const [data] = await Promise.all([
        pipeline.run(files.settled, options),
        shown.then(() => new Promise((resolve) => setTimeout(resolve, hold))),
        loadPlayer(),
      ])
      // No movements in those files: the working screen says so, and so does this.
      if (!data) return cue('wrapped-failed')
      setWrapped(data)
      // The moment the app is for: the cue lands as the player rolls in.
      cue('wrapped-ready')
      await play(data, false, entry)
    } catch (error) {
      // The player could not be fetched: the files and the choice are still on the upload page.
      console.error(error)
      showUpload()
    } finally {
      busy.current = false
    }
  }

  async function open(load: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    try {
      await load()
    } finally {
      busy.current = false
    }
  }

  async function playSample(entry?: Entry) {
    // Code-split on purpose: the sample year is only needed once someone asks for it.
    const { sampleWrapped } = await import('./sample/wrapped')
    await play(sampleWrapped, true, entry)
  }

  function showUpload() {
    pipeline.reset()
    void changeScreen('back', () => setScreen({ name: 'upload' }))
  }

  /** Closes the player through its history entry, so Back never finds a stale one; `popstate` then shows the upload page. */
  function closePlayer() {
    if (isPlayerEntry(history.state)) history.back()
    else showUpload()
  }

  // Development deep links, for working on one story at a time. The static guard keeps them out of production.
  const openLink = useEffectEvent(() => {
    if (import.meta.env.DEV && link) {
      if (link.demo === 'sample') void playSample(link)
      else if (link.demo === 'empty') void start({ ai: false, excludedCardholders: [] })
      else {
        void loadDemoStatements('bac').then((statements) => {
          files.add(statements)
          return start({ ai: link.ai, excludedCardholders: [] }, link)
        })
      }
    }
  })
  const linked = useRef(false)
  useEffect(() => {
    // Once, also under StrictMode's second mount.
    if (linked.current) return
    linked.current = true
    openLink()
  }, [])

  // The URL decides between the home page and the policy: after a link inside the app, and after the browser's back or forward.
  const showRoute = useEffectEvent(async () => {
    const route = readRoute(location.pathname)
    // Back from the player, the button or the edge swipe: the player closes and the Wrapped stays in memory.
    if (screen.name === 'playing' && !isPlayerEntry(history.state)) return showUpload()
    // Forward into an entry whose player is gone, or a reload on one: it is the home page now.
    if (screen.name !== 'playing' && isPlayerEntry(history.state)) history.replaceState(null, '')
    if (route === 'privacy') {
      if (screen.name === 'privacy') return
      const { PrivacyPage } = await loadPrivacy()
      // Loaded at this URL: there is no screen to leave, so nothing to animate and no focus to move.
      if (screen.name === 'opening') return setScreen({ name: 'privacy', Page: PrivacyPage, arrived: false })
      pipeline.reset()
      void changeScreen('board', () => {
        window.scrollTo(0, 0)
        setScreen({ name: 'privacy', Page: PrivacyPage, arrived: true })
      })
    } else if (screen.name === 'privacy' || screen.name === 'opening') {
      void changeScreen('back', () => {
        window.scrollTo(0, 0)
        setScreen({ name: 'upload' })
      })
    }
  })
  useEffect(() => {
    const show = () => void showRoute()
    show()
    window.addEventListener('popstate', show)
    window.addEventListener(ROUTE_EVENT, show)
    return () => {
      window.removeEventListener('popstate', show)
      window.removeEventListener(ROUTE_EVENT, show)
    }
  }, [])

  const page = screen.name === 'privacy' || screen.name === 'opening' ? 'privacy' : 'home'
  useEffect(() => describePage(page), [page])

  if (screen.name === 'playing') {
    const { Player, data, sample, story, paused } = screen
    return (
      <Player
        data={data}
        sample={sample}
        initialStory={story}
        initialPaused={paused}
        onClose={closePlayer}
        onStartOver={() => {
          files.clear()
          setWrapped(null)
          closePlayer()
        }}
      />
    )
  }

  // One livery under every page, so starting only speeds it up.
  return (
    <>
      <Livery mode={screen.name === 'working' ? 'working' : opening === 'stage' ? 'opening' : 'rest'} />
      {screen.name === 'upload' ? (
        <UploadPage
          files={files}
          banks={banks}
          cardholders={cardholders}
          excludedCardholders={excluded}
          ai={personalised}
          aiLocked={aiLocked}
          onCardholderChange={(key, included) => setExcludedKeys(setIncluded(excluded, key, included))}
          onAiChange={setAi}
          onStart={() => void start({ ai: personalised, excludedCardholders: excluded })}
          onSample={() => void open(() => playSample())}
          onSampleNear={() => {
            // Ahead of the press: the player's code and the sample year.
            void loadPlayer()
            void import('./sample/wrapped')
          }}
          onReopen={wrapped ? () => void open(() => play(wrapped, false)) : undefined}
        />
      ) : screen.name === 'working' ? (
        <Working state={pipeline.state} reading={readingProgress(files.entries)} banks={banks} onBack={showUpload} />
      ) : screen.name === 'privacy' ? (
        <screen.Page arrived={screen.arrived} />
      ) : null}
    </>
  )
}
