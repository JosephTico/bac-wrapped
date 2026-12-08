import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { At, kickLivery, Sticker, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { boards, counter, TEASER } from './copy'
import { front } from './front'
import './observations.css'

const REVEAL = 2.6
/** How long a board stays in front before the next one lands by itself. */
const BOARD_MS = 4000
/** Earlier boards kept visible behind the one in front. */
const STACKED = 3

export function Observations({ data }: StoryProps) {
  const list = useMemo(() => boards(data), [data])
  const last = list.length - 1
  const [index, setIndex] = useState(0)
  /** The first board has landed: steps and the per-board clock start here. */
  const [revealed, setRevealed] = useState(false)
  const stack = useRef<HTMLDivElement>(null)

  const story = useStoryTimeline(
    {
      reveal: REVEAL,
      settle: REVEAL + 0.6,
      // The player's clock only runs on the last board; the others advance on their own timer.
      waiting: !revealed || index < last,
      onStep(direction) {
        if (!revealed) {
          // A tap during the teaser skips it; going back leaves the story.
          if (direction === 'previous') return false
          story.timeline()?.seek(REVEAL + 0.01)
          return true
        }
        const next = index + (direction === 'next' ? 1 : -1)
        if (next < 0 || next > last) return false
        setIndex(next)
        return true
      },
    },
    (tl, at) => {
      tl.fromTo('.obs-stack', { autoAlpha: 0, scale: 1.5 }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: at.motion.ease.snap }, at.reveal)
      tl.call(() => setRevealed(true), [], at.reveal)
      at.kick(at.reveal + 0.1)
      at.fadeUp('.obs-counter', at.reveal + 0.3)
    },
  )

  // Coming back to the story replays it from its first board.
  const [wasActive, setWasActive] = useState(story.active)
  if (story.active !== wasActive) {
    setWasActive(story.active)
    if (story.active) {
      setIndex(0)
      setRevealed(false)
    }
  }

  // Each board advances by itself after four seconds of play; a hold or the share sheet stops its clock.
  const remaining = useRef(BOARD_MS)
  useEffect(() => {
    remaining.current = BOARD_MS
  }, [index, revealed])
  const { active, playing, reducedMotion } = story
  useEffect(() => {
    if (!active || !playing || !revealed || index >= last) return
    const started = performance.now()
    const timer = window.setTimeout(() => setIndex(index + 1), remaining.current)
    return () => {
      window.clearTimeout(timer)
      remaining.current -= performance.now() - started
    }
  }, [active, playing, revealed, index, last])

  useEffect(() => {
    front.index = index
  }, [index])

  // Earlier boards hang from the top edge of the one in front, whatever its height.
  useLayoutEffect(() => {
    const root = stack.current
    const board = root?.children[index]
    if (!root || !(board instanceof HTMLElement)) return
    const measure = () => root.style.setProperty('--front-half', `${board.offsetHeight / 2}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(board)
    return () => observer.disconnect()
  }, [index])

  // The forecast lands with a livery kick.
  const { contextSafe, scope } = story
  useEffect(() => {
    if (!revealed || reducedMotion || last === 0 || index !== last) return
    contextSafe(() => kickLivery(scope.current))()
  }, [revealed, reducedMotion, index, last, contextSafe, scope])

  return (
    <Story story={story} livery="chevron" teaser={teaserText(data, 'observations', TEASER)}>
      <At y={48}>
        <div ref={stack} className="obs-stack">
          {list.map((board, position) => {
            const depth = index - position
            const state = depth === 0 ? 'front' : depth < 0 ? 'ahead' : depth <= STACKED ? 'behind' : 'gone'
            const tilt = board.forecast ? '0deg' : position % 2 === 0 ? '-2deg' : '2deg'
            return (
              <div
                key={position}
                className="obs-board"
                data-board={board.tone}
                data-state={state}
                data-forecast={board.forecast || undefined}
                style={{ '--depth': Math.max(depth, 0), '--tilt': tilt } as CSSProperties}
              >
                <p>{board.text}</p>
                {board.forecast && (
                  <Sticker size="lead" className="obs-year">
                    {data.year + 1}
                  </Sticker>
                )}
              </div>
            )
          })}
        </div>
      </At>
      {/* Centred, y 83: at the start gutter the chevron livery would run behind it. */}
      <At y={83} className="obs-counter">
        <Tag>{counter(index + 1, list.length)}</Tag>
      </At>
    </Story>
  )
}
