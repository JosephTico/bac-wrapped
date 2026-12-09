import gsap from 'gsap'
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { sound } from '../../sound'
import { StorySlotContext } from '../types'
import { EXPAND } from './copy'
import { EXPAND_WINDOW, moreEdges, nodeClip, wheelIntent, type WheelFrom } from './expand-rules'
import { motion } from './motion'
import { At, type Tone } from './parts'
import type { ExpandNodeState } from './useExpandNode'
import './expand.css'

/**
 * Expansion: the one way a story shows more than fits its frame. It has two
 * forms, and a story picks the one that is true of what it holds.
 *
 * - A story expands (`ExpandStory`) when the whole of it is the head of a
 *   longer list of the same thing: the five merchants of `top-merchants` are
 *   the first five of a ranking. It opens with its opener (`Ver el top 43`), a
 *   swipe up, the wheel or `ArrowDown`.
 * - A node expands (`ExpandNode`) when one element of the story is made of
 *   smaller things: a category of its merchants, a month of its purchases.
 *   It opens with a tap on the node.
 *
 * What both keep, so a story only supplies its content:
 * - The mark. Everything that expands carries `ExpandMark`, a chevron that
 *   points down and turns up once open. A board that turns over (`Flip`)
 *   never carries it. The words are the kit's (`EXPAND` in `copy.ts`).
 * - One movement, on the story's own curve (`--ease-snap`), that moves
 *   nothing but a scroll offset or a clip: no row is laid out again. Under
 *   reduced motion it is there at once.
 * - The window (`EXPAND_WINDOW`): what an expansion scrolls stays under the
 *   top band and above the share bar's plate, and is never drawn over them.
 * - Native scroll inside the window, with the edges fading and a round mark
 *   standing where there are more rows. A sideways swipe still changes story.
 * - The way back: the control that opened it, a close control, `Escape`
 *   (before it reaches the player), and for a story a scroll back to the top.
 * - The hold: the story stops going on by itself as soon as it is expanded
 *   or scrolled, and the player's next arrow asks after five seconds.
 * - Focus goes into what opened and returns to what opened it.
 * - A new visit starts folded and at the top.
 */

const WHEEL_IDLE_MS = 160
/** How long the window has to be still before it is taken to a stop it did not reach by itself. */
const SETTLE_IDLE_MS = 180
const WINDOW_VARS = { '--expand-top': EXPAND_WINDOW.top, '--expand-bottom': EXPAND_WINDOW.bottom } as CSSProperties
const FIELDS = 'input, textarea, select, [contenteditable], dialog'

/** The mark of everything that expands. `up` once it is open: the same mark folds it. */
export function ExpandMark({ up = false }: { up?: boolean }) {
  return (
    <svg className="kit-expand-mark" viewBox="0 0 24 24" data-up={up || undefined} aria-hidden="true">
      <path d="M5 9l7 7 7-7" />
    </svg>
  )
}

export interface ExpandStoryProps {
  /** The opener's words, `EXPAND.all(count)`. Null when the story already shows everything: it renders as it is. */
  label: string | null
  /** The sheet's heading and its name for assistive tech. */
  title: string
  /** Where the opener stands, in % of the frame's height: free ground under the story's own parts, inside the window. */
  openerY: number
  /** What the story opens into. */
  sheet: ReactNode
  /** The parts of the story a finger can start a swipe on, placed on the frame's grid with `<At>` as always. */
  children: ReactNode
}

/**
 * A story that opens into all of its kind. Its parts are pinned in a native
 * vertical scroller and the sheet is the scroller's second stop, so the
 * sheet follows the finger up over the story and clicks into place; inside
 * the sheet the same scroller runs through the rows. Bring the opener in
 * with `at.fadeUp('.kit-expand-opener', time)` once the story's parts are in.
 *
 * ```tsx
 * <ExpandStory label={count ? EXPAND.all(count) : null} title={HEADING} openerY={79} sheet={<RankList … />}>
 *   <At y={21} h={55}>…the five rows…</At>
 * </ExpandStory>
 * ```
 */
export function ExpandStory({ label, title, openerY, sheet, children }: ExpandStoryProps) {
  const slot = useContext(StorySlotContext)
  const visit = slot?.active ? slot.epoch : -1
  const active = slot?.active === true
  const reduced = slot?.reducedMotion === true
  const hold = slot?.hold
  const scroller = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  /** What the listeners read: where the scroller rests, whether the person has taken the pace, and a move of ours in flight. */
  const now = useRef({ expanded: false, taken: false, tween: null as gsap.core.Tween | null })
  const sheetId = useId()

  const take = useCallback(() => {
    if (now.current.taken) return
    now.current.taken = true
    hold?.()
  }, [hold])

  const stop = useCallback(() => {
    now.current.tween?.kill()
    now.current.tween = null
    scroller.current?.removeAttribute('data-moving')
  }, [])

  /** Opens or folds in one movement. A finger or a wheel that comes in takes over from it. */
  const move = useCallback(
    (to: 'sheet' | 'story') => {
      const root = scroller.current
      if (!root) return
      stop()
      take()
      const top = to === 'sheet' ? root.clientHeight : 0
      if (reduced) {
        root.scrollTop = top
        return
      }
      const { ease, duration } = motion()
      const at = { top: root.scrollTop }
      // Snapping would pull every frame to the nearest stop.
      root.setAttribute('data-moving', '')
      now.current.tween = gsap.to(at, { top, duration: duration.beat, ease: ease.snap, onUpdate: () => void (root.scrollTop = at.top), onComplete: stop })
    },
    [reduced, stop, take],
  )

  // A new visit starts folded, at the top, with nothing held.
  const [seen, setSeen] = useState(visit)
  if (seen !== visit) {
    setSeen(visit)
    setExpanded(false)
  }
  useLayoutEffect(() => {
    stop()
    now.current.taken = false
    now.current.expanded = false
    if (scroller.current) scroller.current.scrollTop = 0
  }, [visit, stop])

  // The listeners below live as long as the scroller: they reach the latest callbacks through this, so a render in the middle of a gesture does not drop it.
  const latest = useRef({ move, stop, take })
  useLayoutEffect(() => {
    latest.current = { move, stop, take }
  })

  // The scroller is the source of truth: `expanded` follows where it is.
  useLayoutEffect(() => {
    const root = scroller.current
    if (!root) return
    let frame = 0
    /** A finger on the window, and the wait for it to be still. */
    const still = { touching: false, timer: 0 }
    const sync = () => {
      frame = 0
      const step = root.clientHeight
      const open = step > 0 && root.scrollTop > step / 2
      // Past the sheet's top the rows scroll freely: the stops are for the way between the story and the sheet.
      root.toggleAttribute('data-inside', step > 0 && root.scrollTop > step + 1)
      root.toggleAttribute('data-more-below', open && moreEdges(root.scrollTop, step, root.scrollHeight).below)
      // Nothing here scrolls sideways: a `scrollIntoView` that tried is undone. Not under a finger: writing the offset there ends the scroll the finger is making.
      if (root.scrollLeft !== 0 && !still.touching) root.scrollLeft = 0
      if (root.scrollTop > 1) latest.current.take()
      if (open === now.current.expanded) return
      now.current.expanded = open
      setExpanded(open)
    }
    // Between its two stops the window never rests. Snapping takes it to one; where it did not (a fling that came up out of the sheet, a browser that let go early), this does.
    const settle = () => {
      still.timer = 0
      const step = root.clientHeight
      if (still.touching || now.current.tween || step === 0) return
      if (root.scrollTop > 1 && root.scrollTop < step - 1) latest.current.move(root.scrollTop > step / 2 ? 'sheet' : 'story')
    }
    const settleSoon = () => {
      window.clearTimeout(still.timer)
      still.timer = window.setTimeout(settle, SETTLE_IDLE_MS)
    }
    const onScroll = () => {
      frame ||= requestAnimationFrame(sync)
      settleSoon()
    }
    // A notch of a mouse wheel is less than half a window and would snap back: past a nudge it opens or folds.
    const wheel = { sum: 0, from: 'story' as WheelFrom, timer: 0 }
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || event.ctrlKey || now.current.tween) return
      if (!wheel.timer) {
        // Where it rested: the scroller has already moved by the time this is heard.
        wheel.from = !now.current.expanded ? 'story' : root.scrollTop <= root.clientHeight + 2 ? 'top' : 'inside'
        wheel.sum = 0
      }
      wheel.sum += event.deltaY
      window.clearTimeout(wheel.timer)
      wheel.timer = window.setTimeout(() => {
        wheel.timer = 0
        const intent = wheelIntent(wheel.sum, wheel.from)
        if (intent) latest.current.move(intent)
      }, WHEEL_IDLE_MS)
    }
    const onTouchStart = () => {
      still.touching = true
      latest.current.stop()
    }
    const onTouchEnd = () => {
      still.touching = false
      settleSoon()
    }
    root.addEventListener('scroll', onScroll, { passive: true })
    root.addEventListener('wheel', onWheel, { passive: true })
    root.addEventListener('touchstart', onTouchStart, { passive: true })
    root.addEventListener('touchend', onTouchEnd, { passive: true })
    root.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(wheel.timer)
      window.clearTimeout(still.timer)
      root.removeEventListener('scroll', onScroll)
      root.removeEventListener('wheel', onWheel)
      root.removeEventListener('touchstart', onTouchStart)
      root.removeEventListener('touchend', onTouchEnd)
      root.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [label])

  // Focus goes into the sheet when it opens and back to the opener when it folds, once the person has acted.
  useEffect(() => {
    if (!now.current.taken) return
    ;(expanded ? back : opener).current?.focus({ preventScroll: true })
  }, [expanded])

  // In the capture phase: `Escape` folds the sheet before the player takes it to close.
  useEffect(() => {
    if (!active || label === null) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.target instanceof Element && event.target.closest(FIELDS)) return
      const root = scroller.current
      if (!root) return
      const open = now.current.expanded
      const atTop = root.scrollTop <= root.clientHeight + 2
      const fold = open && (event.key === 'Escape' || (atTop && (event.key === 'ArrowUp' || event.key === 'PageUp' || event.key === 'Home')))
      const unfold = !open && (event.key === 'ArrowDown' || event.key === 'PageDown')
      if (!fold && !unfold) return
      event.preventDefault()
      move(fold ? 'story' : 'sheet')
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [active, label, move])

  if (label === null) return <>{children}</>
  return (
    <div ref={scroller} className="kit-expand-scroller" style={WINDOW_VARS} data-expanded={expanded || undefined}>
      <div className="kit-expand-stage" inert={expanded}>
        {children}
        <At y={openerY} className="kit-expand-opener-at">
          <button ref={opener} type="button" className="kit-expand-opener" aria-expanded={expanded} aria-controls={sheetId} onClick={() => move('sheet')}>
            {label}
            <ExpandMark />
          </button>
        </At>
      </div>
      <div className="kit-expand-stop" />
      {/* A tap inside the sheet is the sheet's: it does not change story. */}
      <section id={sheetId} className="kit-expand-sheet" aria-label={title} inert={!expanded} data-interactive="">
        <header className="kit-expand-head">
          <h2 className="kit-expand-title">{title}</h2>
          <button ref={back} type="button" className="kit-expand-back" onClick={() => move('story')} {...sound('collapse')}>
            {EXPAND.back}
            <ExpandMark up />
          </button>
        </header>
        {sheet}
        <span className="kit-expand-more" aria-hidden="true">
          <ExpandMark />
        </span>
      </section>
    </div>
  )
}

export interface ExpandNodeProps<T> {
  state: ExpandNodeState<T>
  /** The open node's own face, kept as the panel's head. */
  head: ReactNode
  /** The head's name for assistive tech: the node's name. */
  label: string
  /** The node's colours. */
  tone?: Tone
  /** What the node is made of: a `<RankList>`. */
  children: ReactNode
}

/**
 * The panel a node opens into, drawn over the area its story gives it (put
 * it inside a positioned box as large as the room it may take, usually the
 * `<At>` that holds the nodes). It is as tall as its content and never
 * taller than that area: past it, the rows scroll inside. It grows out of
 * the node and folds back into it.
 *
 * ```tsx
 * const node = useExpandNode<number>()
 * <button aria-expanded={node.open === index} onClick={(event) => node.toggle(index, event.currentTarget)} />
 * <ExpandNode state={node} head={…} label={name} tone={tone}><RankList … /></ExpandNode>
 * ```
 */
export function ExpandNode<T>({ state, head, label, tone, children }: ExpandNodeProps<T>) {
  const slot = useContext(StorySlotContext)
  const reduced = slot?.reducedMotion === true
  const { open, shown, origin, settle, close } = state
  const opening = open !== null
  const area = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const headButton = useRef<HTMLButtonElement>(null)
  const rows = useRef<HTMLDivElement>(null)
  const settled = useRef(settle)
  useLayoutEffect(() => {
    settled.current = settle
  })

  // The cue follows the rows: scrolled, resized, or changed for another node's.
  useLayoutEffect(() => {
    const element = rows.current
    if (!element) return
    const update = () => {
      const { above, below } = moreEdges(element.scrollTop, element.clientHeight, element.scrollHeight)
      element.toggleAttribute('data-more-above', above)
      element.toggleAttribute('data-more-below', below)
    }
    element.scrollTop = 0
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    for (const child of element.children) observer.observe(child)
    element.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', update)
    }
  }, [shown])

  // One movement: the panel's clip runs between its node's box and its own, and the panel is only there while it is larger than its node.
  useLayoutEffect(() => {
    const box = area.current
    const board = panel.current
    const node = origin.current
    if (!box || !board || shown === null) return
    if (opening) {
      if (node) box.style.setProperty('--node-top', `${Math.max(0, node.getBoundingClientRect().top - box.getBoundingClientRect().top)}px`)
      headButton.current?.focus({ preventScroll: true })
    }
    const done = () => {
      if (opening) return
      settled.current()
      node?.focus({ preventScroll: true })
    }
    if (reduced || !node) return done()
    const clip = nodeClip(node.getBoundingClientRect(), board.getBoundingClientRect())
    const folded = `inset(${clip.top}px ${clip.right}px ${clip.bottom}px ${clip.left}px round var(--story-radius-board))`
    const whole = 'inset(0px 0px 0px 0px round var(--story-radius-board))'
    const { ease, duration } = motion()
    const length = opening ? duration.beat : duration.fast * 1.4
    const timeline = gsap.timeline({ onComplete: done })
    timeline.fromTo(board, { clipPath: opening ? folded : whole }, { clipPath: opening ? whole : folded, duration: length, ease: ease.snap }, 0)
    // The panel is not its node: closed down to the node's box it would show a slice of its rows and then be gone.
    // It lets the node through as it closes on it, and comes out of the node the same way.
    if (opening) timeline.fromTo(board, { opacity: 0 }, { opacity: 1, duration: length * 0.3, ease: 'none' }, 0)
    else timeline.fromTo(board, { opacity: 1 }, { opacity: 0, duration: length * 0.6, ease: 'power1.in' }, length * 0.4)
    return () => void timeline.kill()
  }, [opening, shown, reduced, origin])

  if (shown === null) return null
  return (
    <div ref={area} className="kit-expand-node">
      <div className="kit-expand-node-spacer" />
      {/* A tap inside the panel is the panel's: it does not change story. */}
      <div ref={panel} className="kit-expand-panel" data-tone={tone} data-interactive="">
        <button ref={headButton} type="button" className="kit-expand-node-head" aria-expanded={opening} aria-label={`${label}, ${EXPAND.close}`} onClick={close}>
          <span className="kit-expand-node-face">{head}</span>
          <ExpandMark up />
        </button>
        <div ref={rows} className="kit-expand-window" tabIndex={0} role="group" aria-label={label}>
          {children}
        </div>
        <span className="kit-expand-more" aria-hidden="true">
          <ExpandMark />
        </span>
      </div>
    </div>
  )
}

/** The face most nodes keep as the head of their panel: the node's name and amount, and a quieter line of its own facts. */
export function ExpandFace({ name, amount, facts }: { name: string; amount: string; facts?: string }) {
  return (
    <span className="kit-expand-face">
      <span className="kit-expand-face-name">{name}</span>
      <span className="kit-expand-face-amount">{amount}</span>
      {facts && <span className="kit-expand-face-facts">{facts}</span>}
    </span>
  )
}
