import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Tone } from './ai/types'
import type { PipelineOptions } from './app/pipeline'
import { changeScreen } from './app/transition'
import { usePipeline } from './app/usePipeline'
import { Working } from './app/Working'
import type { WrappedData } from './insights/types'
import type { Player as PlayerComponent } from './player/Player'
import type { StoryId } from './stories/ids'
import { loadDemoStatements, readDemoLink } from './upload/demo'
import { readingProgress } from './upload/files'
import { UploadPage } from './upload/UploadPage'
import { useStatementFiles } from './upload/useStatementFiles'
import './app/app.css'

let playerModule: Promise<{ Player: typeof PlayerComponent }> | undefined
// Code-split on purpose: GSAP and the stories load only when a Wrapped is about to play.
const loadPlayer = () => (playerModule ??= import('./player/Player'))

/** Long enough for the working route to be read before it rolls away, when the build itself is instant. */
const WORKING_MIN_MS = 900

/** Where the player opens. Only the development deep links set these. */
interface Entry {
  story?: StoryId
  paused?: boolean
}

type Screen =
  | { name: 'upload' }
  | { name: 'working' }
  | ({ name: 'playing'; Player: typeof PlayerComponent; data: WrappedData; sample: boolean } & Entry)

export default function App() {
  const [link] = useState(() => (import.meta.env.DEV ? readDemoLink(location.search) : null))
  const [screen, setScreen] = useState<Screen>({ name: 'upload' })
  const [ai, setAi] = useState<boolean | null>(link?.demo === 'local' ? link.ai : null)
  const [tone, setTone] = useState<Tone>(link?.demo === 'local' ? link.tone : 'hype')
  /** The last Wrapped built, kept so closing the player does not lose it. */
  const [wrapped, setWrapped] = useState<WrappedData | null>(null)
  const files = useStatementFiles()
  const pipeline = usePipeline()

  async function play(data: WrappedData, sample: boolean, transition: 'fade' | 'roll', entry: Entry = {}) {
    const { Player } = await loadPlayer()
    changeScreen(transition, () => setScreen({ name: 'playing', Player, data, sample, ...entry }))
  }

  async function start(options: PipelineOptions, entry?: Entry) {
    changeScreen('fade', () => setScreen({ name: 'working' }))
    try {
      const [data] = await Promise.all([
        pipeline.run(files.settled, options),
        new Promise((resolve) => setTimeout(resolve, WORKING_MIN_MS)),
        loadPlayer(),
      ])
      if (!data) return
      setWrapped(data)
      await play(data, false, 'roll', entry)
    } catch (error) {
      // The player could not be fetched: the files and the choice are still on the upload page.
      console.error(error)
      showUpload()
    }
  }

  async function playSample(entry?: Entry) {
    // Code-split on purpose: the sample year is only needed once someone asks for it.
    const { sampleWrapped } = await import('./sample/wrapped')
    await play(sampleWrapped, true, 'fade', entry)
  }

  function showUpload() {
    pipeline.reset()
    changeScreen('fade', () => setScreen({ name: 'upload' }))
  }

  // Development deep links, for working on one story at a time. The static guard keeps them out of production.
  const openLink = useEffectEvent(() => {
    if (import.meta.env.DEV && link) {
      if (link.demo === 'sample') void playSample(link)
      else {
        void loadDemoStatements().then((statements) => {
          files.add(statements)
          return start({ ai: link.ai, tone: link.tone }, link)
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

  switch (screen.name) {
    case 'upload':
      return (
        <UploadPage
          files={files}
          ai={ai}
          tone={tone}
          onAiChange={setAi}
          onToneChange={setTone}
          onStart={() => void start({ ai: ai === true, tone })}
          onSample={() => void playSample()}
          onReopen={wrapped ? () => void play(wrapped, false, 'fade') : undefined}
        />
      )
    case 'working':
      return <Working state={pipeline.state} reading={readingProgress(files.entries)} onBack={showUpload} />
    case 'playing': {
      const { Player, data, sample, story, paused } = screen
      return (
        <Player
          data={data}
          sample={sample}
          initialStory={story}
          initialPaused={paused}
          onClose={showUpload}
          onStartOver={() => {
            files.clear()
            setWrapped(null)
            showUpload()
          }}
        />
      )
    }
  }
}
