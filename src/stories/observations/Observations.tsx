import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { At, kickLivery, Sticker, Story, Tag, useStoryTimeline } from '../kit'
import { cue, silent } from '../../sound'
import { StorySlotContext, type StoryProps } from '../types'
import { announce, boards, counter, MOVES, TEASER } from './copy'
import { front } from './front'
import './observations.css'

const REVEAL = 2.6
/** How long a board stays in front before the next one arrives by itself. */
const BOARD_MS = 4000
/** How far from a board the scroller may rest and still be on it, in boards. */
const ON_BOARD = 0.01
/** A turn of the wheel shorter than half a board would snap back; past this many pixels it moves one board instead. */
const WHEEL_NUDGE = 40
/** A wheel gesture is over once no wheel event has come for this long. */
const WHEEL_IDLE_MS = 160

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/**
 * The boards are the stops of a native vertical scroller with mandatory
 * snapping: a finger, a wheel or a trackpad moves them with the platform's
 * own momentum and one swipe moves one board. The stack itself does not
 * scroll: it is pinned, and every frame it is drawn from where the scroller
 * is, so a board follows the finger and the ones before it stay as strips.
 * The buttons, the keys and the clock only ask the scroller to move.
 */
export function Observations({ data }: StoryProps) {
  const list = useMemo(() => boards(data), [data])
  const last = list.length - 1
  /** The board the scroller is on, or nearest to. */
  const [index, setIndex] = useState(0)
  const slot = useContext(StorySlotContext)
  /** The first board has arrived: the scroller, the keys and the per-board clock start here. Under reduced motion it is there from the start. */
  const [arrived, setRevealed] = useState(false)
  const revealed = arrived || slot?.reducedMotion === true
  /** The person moved a board this visit: the story stays where they left it. */
  const [moved, setMoved] = useState(false)
  // A swipe is not a control, so the story tells the player itself that the person has taken over.
  const hold = slot?.hold
  useEffect(() => {
    if (moved) hold?.()
  }, [moved, hold])
  const scroller = useRef<HTMLDivElement>(null)
  const stack = useRef<HTMLDivElement>(null)
  const heights = useRef<number[]>([])
  /** The board `index` holds, for the scroll handler. */
  const shown = useRef(0)
  /** Where a move of ours is heading, until the scroller gets there or the person takes over. */
  const aim = useRef<number | null>(null)

  const story = useStoryTimeline(
    {
      reveal: REVEAL,
      settle: REVEAL + 0.6,
      // The player's clock only runs on the last board, and never once the person has moved one.
      waiting: !revealed || index < last || moved,
    },
    (tl, at) => {
      tl.fromTo('.obs-stack', { autoAlpha: 0, scale: 1.5 }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: at.motion.ease.snap }, at.reveal)
      tl.call(() => setRevealed(true), [], at.reveal)
      at.kick(at.reveal + 0.1)
      if (last > 0) at.fadeUp('.obs-controls', at.reveal + 0.3)
    },
  )
  const { active, playing, reducedMotion, contextSafe, scope } = story

  /** Draws the stack for where the scroller is, and returns that place in boards. */
  const paint = useCallback(() => {
    const root = scroller.current
    const pile = stack.current
    if (!root || !pile) return 0
    const step = root.firstElementChild?.nextElementSibling?.getBoundingClientRect().height ?? 0
    const place = step > 0 ? clamp(root.scrollTop / step, 0, last) : 0
    const under = Math.floor(place)
    const mix = place - under
    const height = (heights.current[under] ?? 0) * (1 - mix) + (heights.current[Math.min(under + 1, last)] ?? 0) * mix
    // Earlier boards hang from the top edge of the one in front, whatever its height.
    pile.style.setProperty('--front-half', `${height / 2}px`)
    Array.from(pile.children).forEach((board, position) => {
      if (!(board instanceof HTMLElement)) return
      const depth = place - position
      board.style.setProperty('--in', String(clamp(depth + 1, 0, 1)))
      board.style.setProperty('--back', String(clamp(depth, 0, 1)))
      board.style.setProperty('--depth', String(Math.max(depth, 0)))
    })
    return place
  }, [last])

  /** Asks the scroller for a board. The person's moves hold the story; the clock's do not. */
  const show = useCallback(
    (target: number, by: 'person' | 'clock') => {
      const root = scroller.current
      const step = root?.firstElementChild?.nextElementSibling?.getBoundingClientRect().height ?? 0
      if (!root || step === 0 || target < 0 || target > last) return
      if (by === 'person') {
        setMoved(true)
        // A button, a key, a tap or the wheel: heard as the board starts to move.
        if (target !== shown.current) cue(target > shown.current ? 'next' : 'previous')
      }
      aim.current = target
      root.scrollTo({ top: target * step, behavior: reducedMotion ? 'instant' : 'smooth' })
    },
    [last, reducedMotion],
  )
  // A second press before the first has arrived builds on where it is heading.
  const step = useCallback((by: -1 | 1) => show((aim.current ?? shown.current) + by, 'person'), [show])

  // A new visit starts at the first board, with nothing held.
  const visit = slot?.active ? slot.epoch : -1
  const [seen, setSeen] = useState(visit)
  if (seen !== visit) {
    setSeen(visit)
    setIndex(0)
    setRevealed(false)
    setMoved(false)
  }
  useLayoutEffect(() => {
    shown.current = 0
    aim.current = null
    scroller.current?.scrollTo({ top: 0, behavior: 'instant' })
    paint()
  }, [visit, paint])

  // The scroller is the source of truth: the stack is drawn from it every frame, and `index` follows it.
  useLayoutEffect(() => {
    const root = scroller.current
    const pile = stack.current
    if (!root || !pile) return
    let frame = 0
    const update = () => {
      frame = 0
      const place = paint()
      const near = Math.round(place)
      const resting = Math.abs(place - near) < ON_BOARD
      // A move of ours has its cue already; a finger on the boards gets one as the next board takes over.
      const ours = aim.current !== null
      if (ours) {
        if (resting && near === aim.current) aim.current = null
      } else if (!resting) setMoved(true)
      if (near === shown.current) return
      if (!ours) cue(near > shown.current ? 'next' : 'previous')
      shown.current = near
      setIndex(near)
    }
    const onScroll = () => {
      frame ||= requestAnimationFrame(update)
    }
    // The person takes over from a move of ours.
    const onTakeOver = () => {
      aim.current = null
    }
    // The wheel is the one input the browser snaps to the nearest board, not to the next: a notch of a mouse wheel would come back.
    const wheel = { from: 0, sum: 0, timer: 0 }
    const onWheel = (event: WheelEvent) => {
      onTakeOver()
      if (event.deltaY === 0 || event.ctrlKey) return
      if (!wheel.timer) {
        wheel.from = shown.current
        wheel.sum = 0
      }
      wheel.sum += event.deltaY
      window.clearTimeout(wheel.timer)
      wheel.timer = window.setTimeout(() => {
        wheel.timer = 0
        if (Math.round(paint()) === wheel.from && Math.abs(wheel.sum) >= WHEEL_NUDGE) show(wheel.from + Math.sign(wheel.sum), 'person')
      }, WHEEL_IDLE_MS)
    }
    const sizes = new ResizeObserver(() => {
      heights.current = Array.from(pile.children, (board) => (board instanceof HTMLElement ? board.offsetHeight : 0))
      paint()
    })
    for (const board of pile.children) sizes.observe(board)
    sizes.observe(root)
    root.addEventListener('scroll', onScroll, { passive: true })
    root.addEventListener('wheel', onWheel, { passive: true })
    root.addEventListener('touchstart', onTakeOver, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(wheel.timer)
      sizes.disconnect()
      root.removeEventListener('scroll', onScroll)
      root.removeEventListener('wheel', onWheel)
      root.removeEventListener('touchstart', onTakeOver)
    }
  }, [paint, show, list])

  // Each board gives way to the next after four seconds of play; a hold or the share sheet stops its clock.
  const remaining = useRef(BOARD_MS)
  useEffect(() => {
    remaining.current = BOARD_MS
  }, [index, revealed])
  useEffect(() => {
    if (!active || !playing || !revealed || moved || index >= last) return
    const started = performance.now()
    const timer = window.setTimeout(() => show(index + 1, 'clock'), remaining.current)
    return () => {
      window.clearTimeout(timer)
      remaining.current -= performance.now() - started
    }
  }, [active, playing, revealed, moved, index, last, show])

  // Arrow up and arrow down move the boards; left and right stay the player's.
  useEffect(() => {
    if (!active || !revealed || last === 0) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog')) return
      event.preventDefault()
      step(event.key === 'ArrowDown' ? 1 : -1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, revealed, last, step])

  useEffect(() => {
    front.index = index
  }, [index])

  // The forecast arrives with a livery kick.
  useEffect(() => {
    if (!revealed || reducedMotion || last === 0 || index !== last) return
    contextSafe(() => kickLivery(scope.current))()
  }, [revealed, reducedMotion, index, last, contextSafe, scope])

  return (
    <Story story={story} livery="chevron" teaser={TEASER}>
      <div ref={scroller} className="obs-scroller" data-locked={!revealed || last === 0 || undefined}>
        {/* Pinned: the stops under it are what scrolls. */}
        <div className="obs-stage">
          <At y={48}>
            {/* The text alternative carries every board. */}
            <div ref={stack} className="obs-stack" aria-hidden="true">
              {list.map((board, position) => (
                <div
                  key={position}
                  className="obs-board"
                  data-board={board.tone}
                  data-front={position === index || undefined}
                  data-forecast={board.forecast || undefined}
                  style={{ '--tilt': board.forecast ? '0deg' : position % 2 === 0 ? '-2deg' : '2deg' } as CSSProperties}
                >
                  <p>{board.text}</p>
                  {board.forecast && (
                    <Sticker size="lead" className="obs-year">
                      {data.year + 1}
                    </Sticker>
                  )}
                </div>
              ))}
            </div>
          </At>
          {last > 0 && (
            // Centred under the stack: at the start gutter the chevron livery would run behind it.
            <At y={78.5}>
              <div className="obs-controls" role="group" aria-label={MOVES.group}>
                <button type="button" className="obs-move" aria-label={MOVES.previous} aria-disabled={index === 0} {...silent} onClick={() => step(-1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 21V3M6 9l6-6 6 6" />
                  </svg>
                </button>
                <Tag className="obs-counter">{counter(index + 1, list.length)}</Tag>
                <button type="button" className="obs-move" aria-label={MOVES.next} aria-disabled={index === last} {...silent} onClick={() => step(1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 3v18M6 15l6 6 6-6" />
                  </svg>
                </button>
              </div>
              {/* Said once the person has moved a board: the clock's own moves stay quiet. */}
              <p className="visually-hidden" role="status">
                {moved ? announce(index + 1, list.length, list[index]?.text ?? '') : ''}
              </p>
            </At>
          )}
        </div>
        {last > 0 && list.map((_, position) => <div key={position} className="obs-stop" />)}
      </div>
    </Story>
  )
}
