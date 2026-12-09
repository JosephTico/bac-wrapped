import gsap from 'gsap'
import { useContext, useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { sound } from '../../sound'
import { StorySlotContext } from '../types'
import { EXPAND } from './copy'
import { EXPAND_WINDOW, moreEdges, nodeClip } from './expand-rules'
import { Marquee } from './Marquee'
import { motion } from './motion'
import { At, type Tone } from './parts'
import { MARQUEE_GROUP, useMarqueeClock, useMarqueeMode } from './useMarquee'
import type { ExpandNodeState } from './useExpandNode'
import { useVisitState } from './visit'
import './expand.css'

/**
 * Expansion: the one way a story shows more than fits its frame. It has two
 * forms, and a story picks the one that is true of what it holds.
 *
 * - A story expands (`ExpandStory`) when the whole of it is the head of a
 *   longer list of the same thing: the five merchants of `top-merchants` are
 *   the first five of a ranking. It opens with its opener (`Ver el top 43`).
 * - A node expands (`ExpandNode`) when one element of the story is made of
 *   smaller things: a category of its merchants, a month of its purchases.
 *   It opens with a tap on the node.
 *
 * What both keep, so a story only supplies its content:
 * - The mark. Everything that expands carries `ExpandMark`, a chevron that
 *   points down and turns up once open. A board that turns over (`Flip`)
 *   never carries it. The words are the kit's (`EXPAND` in `copy.ts`).
 * - One movement, on the story's own curve (`--ease-snap`), that moves
 *   nothing but a transform or a clip: no row is laid out again. Under
 *   reduced motion it is there at once.
 * - The window (`EXPAND_WINDOW`): what an expansion scrolls stays under the
 *   top band and above the share bar's plate, and is never drawn over them.
 * - Native scroll inside the window, and nothing else: no stops, no gesture
 *   of the kit's own on it. The edges fade and a round mark stands where
 *   there are more rows. A sideways swipe still changes story.
 * - The way back: the control that opened it, a close control, and `Escape`
 *   (before it reaches the player).
 * - The hold: the story stops going on by itself as soon as it is expanded,
 *   and the player's next arrow asks after five seconds.
 * - Focus goes into what opened and returns to what opened it.
 * - A new visit starts folded and at the top.
 */

const WINDOW_VARS = { '--expand-top': EXPAND_WINDOW.top, '--expand-bottom': EXPAND_WINDOW.bottom } as CSSProperties

/** The mark of everything that expands. `up` once it is open: the same mark folds it. */
export function ExpandMark({ up = false }: { up?: boolean }) {
  return (
    <svg className="kit-expand-mark" viewBox="0 0 24 24" data-up={up || undefined} aria-hidden="true">
      <path d="M5 9l7 7 7-7" />
    </svg>
  )
}

/** The rows of a scroll window, with the cue that some remain beyond an edge. The cue follows them as they scroll and resize, and they start at the top whenever `key` changes. */
function useRows(key: unknown): RefObject<HTMLDivElement | null> {
  const rows = useRef<HTMLDivElement>(null)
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
  }, [key])
  return rows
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
  /** The parts of the story, placed on the frame's grid with `<At>` as always. */
  children: ReactNode
}

/**
 * A story that opens into all of its kind. The sheet is a board that comes
 * up over the story inside the window and holds the rows in a plain native
 * scroller under a head that stays. It opens from the opener and folds from
 * its head: nothing else moves it, so a finger on the rows only ever scrolls
 * them. Bring the opener in with `at.fadeUp('.kit-expand-opener', time)`
 * once the story's parts are in.
 *
 * ```tsx
 * <ExpandStory label={count ? EXPAND.all(count) : null} title={HEADING} openerY={79} sheet={<RankList … />}>
 *   <At y={21} h={55}>…the five rows…</At>
 * </ExpandStory>
 * ```
 */
export function ExpandStory({ label, title, openerY, sheet, children }: ExpandStoryProps) {
  const slot = useContext(StorySlotContext)
  const active = slot?.active === true
  const reduced = slot?.reducedMotion === true
  const hold = slot?.hold
  const opener = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const sheetBox = useRef<HTMLElement>(null)
  /** Where it is going, and whether the sheet is drawn: a fold outlasts `expanded`. A new visit starts folded. */
  const [expanded, setExpanded] = useVisitState(false)
  const [shown, setShown] = useVisitState(false)
  /** The sheet stands under the window's lower edge before its first movement of a showing. */
  const placed = useRef(false)
  // The sheet's cut names run on one clock, while it is open.
  useMarqueeClock(sheetBox, useMarqueeMode(expanded), shown)
  const rows = useRows(shown)
  const sheetId = useId()

  // One movement: the sheet comes up from under the window's lower edge, and goes back down under it.
  useLayoutEffect(() => {
    const board = sheetBox.current
    if (!board || !shown) {
      placed.current = false
      return
    }
    const done = () => {
      if (expanded) return
      setShown(false)
      opener.current?.focus({ preventScroll: true })
    }
    if (expanded) back.current?.focus({ preventScroll: true })
    if (reduced) {
      gsap.set(board, { yPercent: 0 })
      return done()
    }
    if (!placed.current) gsap.set(board, { yPercent: 100 })
    placed.current = true
    const { ease, duration } = motion()
    const tween = gsap.to(board, { yPercent: expanded ? 0 : 100, duration: expanded ? duration.beat : duration.fast * 1.4, ease: ease.snap, onComplete: done })
    return () => void tween.kill()
  }, [expanded, shown, reduced, setShown])

  // In the capture phase: `Escape` folds the sheet before the player takes it to close.
  useEffect(() => {
    if (!active || !expanded) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // A dialog over the story (the share sheet) closes on this key: the sheet behind it stays open.
      if (event.target instanceof Element && event.target.closest('dialog')) return
      event.preventDefault()
      setExpanded(false)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [active, expanded, setExpanded])

  if (label === null) return <>{children}</>
  return (
    <>
      <div className="kit-expand-stage" inert={expanded}>
        {children}
        <At y={openerY} className="kit-expand-opener-at">
          <button
            ref={opener}
            type="button"
            className="kit-expand-opener"
            aria-expanded={expanded}
            aria-controls={sheetId}
            onClick={() => {
              hold?.()
              setExpanded(true)
              setShown(true)
            }}
          >
            {label}
            <ExpandMark />
          </button>
        </At>
      </div>
      <div className="kit-expand-over" style={WINDOW_VARS} data-open={shown || undefined}>
        {/* A tap inside the sheet is the sheet's: it does not change story. */}
        <section ref={sheetBox} id={sheetId} className="kit-expand-sheet" aria-label={title} inert={!expanded} data-interactive="" {...{ [MARQUEE_GROUP]: '' }}>
          <header className="kit-expand-head">
            <h2 className="kit-expand-title">{title}</h2>
            <button ref={back} type="button" className="kit-expand-back" onClick={() => setExpanded(false)} {...sound('collapse')}>
              {EXPAND.back}
              <ExpandMark up />
            </button>
          </header>
          <div ref={rows} className="kit-expand-window" tabIndex={0} role="group" aria-label={title}>
            {sheet}
          </div>
          <span className="kit-expand-more" aria-hidden="true">
            <ExpandMark />
          </span>
        </section>
      </div>
    </>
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
  // The cue follows the rows: scrolled, resized, or changed for another node's.
  const rows = useRows(shown)
  // The panel's cut names (its head and its rows) run on one clock, and not while it folds.
  useMarqueeClock(panel, useMarqueeMode(opening), shown)
  const settled = useRef(settle)
  useLayoutEffect(() => {
    settled.current = settle
  })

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
      <div ref={panel} className="kit-expand-panel" data-tone={tone} data-interactive="" {...{ [MARQUEE_GROUP]: '' }}>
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

/**
 * The face most nodes keep as the head of their panel: the node's name and amount, and a quieter line of its own facts.
 * A name longer than its room runs as a marquee; the amount beside it stays put.
 */
export function ExpandFace({ name, amount, facts }: { name: string; amount: string; facts?: string }) {
  return (
    <span className="kit-expand-face">
      <Marquee className="kit-expand-face-name">{name}</Marquee>
      <span className="kit-expand-face-amount">{amount}</span>
      {facts && <span className="kit-expand-face-facts">{facts}</span>}
    </span>
  )
}
