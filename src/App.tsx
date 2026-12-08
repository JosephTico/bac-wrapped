import { lazy, Suspense, useState } from 'react'
import { Ready } from './app/Ready'
import { preloadPipeline, usePipeline } from './app/usePipeline'
import { Working } from './app/Working'
import type { WrappedData } from './insights/types'
import { sampleWrapped } from './sample/wrapped'
import { Landing } from './upload/Landing'
import './app/app.css'

// Code-split on purpose: GSAP and the stories load only when a story plays.
const Player = lazy(() => import('./player/Player').then((module) => ({ default: module.Player })))

type Screen =
  | { name: 'landing' }
  | { name: 'working' }
  | { name: 'ready'; data: WrappedData }
  | { name: 'playing'; data: WrappedData; back: 'landing' | 'ready' }

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'landing' })
  const pipeline = usePipeline()

  async function start(files: File[], ai: boolean) {
    setScreen({ name: 'working' })
    const data = await pipeline.start(files, { ai, tone: 'hype' })
    if (data) setScreen({ name: 'ready', data })
  }

  function restart() {
    pipeline.reset()
    setScreen({ name: 'landing' })
  }

  switch (screen.name) {
    case 'landing':
      return (
        <Landing
          onStart={start}
          onSample={() => setScreen({ name: 'playing', data: sampleWrapped, back: 'landing' })}
          onIntent={preloadPipeline}
        />
      )
    case 'working':
      return <Working state={pipeline.state} onBack={restart} />
    case 'ready':
      return (
        <Ready
          data={screen.data}
          state={pipeline.state}
          onPlay={() => setScreen({ name: 'playing', data: screen.data, back: 'ready' })}
          onRestart={restart}
        />
      )
    case 'playing': {
      const { data, back } = screen
      return (
        <Suspense fallback={<div className="player-loading" />}>
          <Player data={data} onClose={() => setScreen(back === 'ready' ? { name: 'ready', data } : { name: 'landing' })} />
        </Suspense>
      )
    }
  }
}
