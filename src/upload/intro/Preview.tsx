import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../player/useReducedMotion'
import { useLooking, whenIdle } from './useLooking'
import type { Reel as ReelComponent } from './Reel'
import { getOpeningPhase } from './opening'
import { STILLS } from './stills/files'
import './preview.css'

interface PreviewProps {
  /** Files are in the list: the preview has left. */
  away: boolean
  /** Files are over the window: the preview holds still. */
  rest: boolean
  /** The page is still opening: the reel waits on its first story. */
  hold: boolean
}

/**
 * The result, playing: a 9:16 board in the header where a few of the sample's
 * own stories play small, one after another. The board is a picture: it takes
 * no press and is hidden from assistive technology. Its one control pauses it.
 *
 * The board is drawn by CSS from the first frame. The stories arrive after
 * the page is up, and play only while somebody can see them.
 */
export function Preview({ away, rest, hold }: PreviewProps) {
  const frame = useRef<HTMLDivElement>(null)
  const looking = useLooking(frame)
  const still = useReducedMotion()
  const [paused, setPaused] = useState(false)
  const [Reel, setReel] = useState<typeof ReelComponent | null>(null)

  // The page opened on the hand, whose middle board (the settled cover) became this one: its still stays on the board
  // until the stories are in, and the reel starts on that same picture.
  const [opened] = useState(() => getOpeningPhase() !== null)

  // Code-split on purpose: the stories and GSAP load once the page is up, the first time the board is seen.
  const wanted = looking && !away && !hold
  useEffect(() => {
    if (!wanted || Reel) return
    let live = true
    const cancel = whenIdle(() => {
      void import('./Reel').then((module) => live && setReel(() => module.Reel))
    })
    return () => {
      live = false
      cancel()
    }
  }, [wanted, Reel])

  return (
    <div className="intro">
      <div className="intro-preview" data-away={away || undefined} data-rest={rest || undefined} inert={away}>
        <div ref={frame} className="intro-frame" data-theme="fluor">
          <div className="intro-screen" aria-hidden="true" inert style={opened ? { backgroundImage: `url(${STILLS.cover})` } : undefined}>
            {Reel && <Reel playing={looking && !away && !rest && !hold && !paused} still={still} startSettled={opened} />}
          </div>
          {!still && (
            <button type="button" className="intro-pause" aria-label={paused ? 'Seguir' : 'Pausar'} onClick={() => setPaused((old) => !old)}>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                {paused ? <path d="M8 5.5v13l11-6.5z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
