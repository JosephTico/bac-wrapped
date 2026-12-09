import { useCallback, useEffect, useMemo, useState, type AnimationEvent } from 'react'
import { resolveThemes } from '../../player/sequence'
import type { StoryId } from '../../stories/ids'
import { StoryFace } from './faces'
import { sampleStories } from './sample-stories'
import './reel.css'

/**
 * A few stories, not a tour: a title, a stack, a night out, a chart and a
 * route, so each looks different from the one before. The totals and the
 * ending are for the person to find in their own. In a reel a story leaves
 * its opening line out (it answers the story before it, which is not here)
 * and starts at its reveal; `rate` is how much faster than written it then
 * plays, so each reaches its settled picture in about two seconds.
 */
const REEL: readonly { id: StoryId; rate: number }[] = [
  { id: 'cover', rate: 1 },
  { id: 'top-merchants', rate: 1.4 },
  { id: 'big-night', rate: 2.2 },
  { id: 'weekdays', rate: 1.4 },
  { id: 'travel', rate: 1.4 },
]

/** A settled story rests this long before the next one turns in. */
const HOLD_MS = 1000
/** A story that never says it has settled is left after this long. */
const MAX_MS = 6000

interface ReelProps {
  /** Somebody is looking and nothing has stopped it. When false nothing runs: no timeline, no timer, no turn. */
  playing: boolean
  /** Reduced motion: the first story's settled picture, and no turn. */
  still: boolean
  /** The page opened on the first story's settled picture (the opening's hand): the reel starts there, not on its entrance. */
  startSettled?: boolean
}

/** In development `?reel=<story>` starts on that story: `scripts/opening-stills.mjs` photographs each one settled. */
function firstIndex(stories: readonly { id: StoryId }[]): number {
  if (!import.meta.env.DEV) return 0
  const asked = new URLSearchParams(location.search).get('reel')
  return Math.max(0, stories.findIndex((story) => story.id === asked))
}

/**
 * The sample's stories, one after another without end: each plays, holds its
 * settled picture, and the next turns in as it does in the player, like the
 * face of a box. The next story is mounted ahead, at its start, so the turn
 * shows it at once.
 */
export function Reel({ playing, still, startSettled = false }: ReelProps) {
  const stories = useMemo(() => sampleStories(REEL.map((entry) => entry.id)), [])
  // As in the player: two stories of one colour in a row are told apart.
  const themes = useMemo(() => resolveThemes(stories.map((story) => story.theme)), [stories])
  const [at, setAt] = useState(() => ({ index: firstIndex(stories), epoch: 0 }))
  // The opening's settled cover is already on the board: the first story is shown as it ended, and the reel goes on from there.
  const rests = startSettled && at.epoch === 0
  const [settled, setSettled] = useState(-1)
  const [turning, setTurning] = useState(false)
  const count = stories.length
  const next = (at.index + 1) % count
  const running = playing && !still

  // The wait before the turn. It starts again after a pause: a story is never left the moment somebody looks back.
  const isSettled = settled === at.epoch
  useEffect(() => {
    if (!running || turning || count < 2) return
    const timer = setTimeout(() => setTurning(true), isSettled || rests ? HOLD_MS : MAX_MS)
    return () => clearTimeout(timer)
  }, [running, turning, count, isSettled, rests, at.epoch])

  const epoch = at.epoch
  const onSettled = useCallback(() => setSettled(epoch), [epoch])

  function land(event: AnimationEvent<HTMLDivElement>) {
    // Stories run CSS animations of their own, and their ends bubble up to here.
    if (event.target !== event.currentTarget || event.animationName !== 'reel-in') return
    setAt({ index: next, epoch: at.epoch + 1 })
    setTurning(false)
  }

  if (count === 0) return null
  const shown = still || count < 2 ? [at.index] : [at.index, next]
  return (
    <div className="reel" data-playing={running || undefined} data-turning={turning || undefined}>
      {shown.map((index) => {
        const current = index === at.index
        return (
          <div
            key={stories[index].id}
            className="reel-face"
            data-story={stories[index].id}
            data-role={current ? 'current' : 'next'}
            onAnimationEnd={current ? undefined : land}
          >
            <StoryFace
              story={stories[index]}
              theme={themes[index]}
              rate={REEL.find((entry) => entry.id === stories[index].id)?.rate ?? 1}
              active={current}
              playing={running}
              still={still || (current && rests)}
              epoch={current ? at.epoch : -1}
              onSettled={onSettled}
            />
          </div>
        )
      })}
    </div>
  )
}
