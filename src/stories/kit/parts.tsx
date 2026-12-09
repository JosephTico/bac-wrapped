import { useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { StorySlotContext, type StoryRuntime } from '../types'
import { clearText, warnCutTags } from './clear'
import { stretchFor } from './fit'
import { FittedBlock, type StorySize } from './FittedBlock'
import { Livery } from './Livery'
import type { LiveryPattern } from './livery-paths'
import { MARQUEE_GROUP, useMarqueeClock, useMarqueeMode, useSettled } from './useMarquee'

export interface StoryRootProps {
  /** What `useStoryTimeline()` returned. */
  story: StoryRuntime
  /** Mounts this livery pattern behind the content. */
  livery?: LiveryPattern
  /** Passed to the livery: 2 stacks a second set of bands. */
  liverySets?: 1 | 2
  /** The teaser sentence. Leave out on a story without a teaser beat. */
  teaser?: string
  /** `center` for the two centred stories; everything else hangs from the start gutter. */
  align?: 'start' | 'center'
  className?: string
  children: ReactNode
}

/**
 * Root of every story: the scope of its timeline, its livery, its teaser and
 * a positioning context that fills the frame. Children are placed with `<At>`.
 *
 * It also keeps text legible: every `[data-clear]` element inside (the kit's
 * `FittedBlock`, `Line`, `Tag` and the teaser) is moved out of the keep-out
 * zone of every livery in the story. Put `data-clear` on raw text of your own.
 */
export function Story({ story, livery, liverySets, teaser, align = 'start', className, children }: StoryRootProps) {
  const { scope } = story
  // The story's cut names run on one clock, once its entrance is over.
  useMarqueeClock(scope, useMarqueeMode(useSettled(scope)))
  // After every render: a story may have mounted new text.
  useLayoutEffect(() => {
    if (scope.current) clearText(scope.current)
  })
  useLayoutEffect(() => {
    const root = scope.current
    if (!root) return
    // Re-run when the frame resizes or a text box changes height; bounded, so two boxes cannot chase each other.
    let size = ''
    let runs = 0
    const observer = new ResizeObserver(() => {
      const now = `${root.clientWidth}x${root.clientHeight}`
      if (now !== size) {
        size = now
        runs = 0
      }
      if (runs++ < 6) clearText(root)
      warnCutTags(root)
    })
    observer.observe(root)
    for (const element of root.querySelectorAll('[data-clear]')) observer.observe(element)
    return () => observer.disconnect()
  }, [scope])

  return (
    <div ref={story.scope} className={className ? `kit-story ${className}` : 'kit-story'} data-align={align} {...{ [MARQUEE_GROUP]: '' }}>
      {livery && <Livery pattern={livery} sets={liverySets} />}
      {teaser && <Teaser>{teaser}</Teaser>}
      {children}
    </div>
  )
}

/**
 * The first beat of a story: a sentence set as a fitted block at
 * `--story-text-title`. The standard timeline drops it in at 0.5 and rolls it
 * out at `T_reveal`. Under reduced motion it is not shown: the frame stands
 * at its settled composition, which states its claim without the opening
 * line, and the text alternative carries the story. Nor in a reel, where the
 * story before it, which the sentence answers, is not there.
 */
export function Teaser({ children }: { children: string }) {
  const slot = useContext(StorySlotContext)
  if (slot?.reducedMotion || slot?.reel) return null
  return (
    <div className="kit-teaser" data-teaser>
      <FittedBlock lines={[children]} size="title" free />
    </div>
  )
}

export interface AtProps {
  /** Top edge, % of the frame's block size. */
  y: number
  /** Start and end edges, % of the frame's inline size. Default the gutters, 6 and 94. */
  x?: number
  to?: number
  /** Block size in % of the frame, when the storyboard gives a band (`y 26–52` is `y={26} h={26}`). */
  h?: number
  className?: string
  children?: ReactNode
}

/** Places its children on the storyboard's grid: `<At y={62}>` is "y 62, x 6–94". */
export function At({ y, x = 6, to = 94, h, className, children }: AtProps) {
  return (
    <div className={className ? `kit-at ${className}` : 'kit-at'} style={{ '--at-y': y, '--at-x': x, '--at-to': to, '--at-h': h } as CSSProperties}>
      {children}
    </div>
  )
}

/** A board colour with its paired ink. `surface` and `accent` follow the theme. */
export type Tone = 'surface' | 'accent' | 'ground' | 'cream' | 'fluor' | 'mandarin' | 'guava' | 'sky' | 'sun' | 'ink' | 'cobalt' | 'tomato' | 'jade'

export interface PlacardProps {
  /** Default `surface`. */
  tone?: Tone
  /** Two holes at the top corners: the mark of a placard that can be turned over. */
  holes?: boolean
  className?: string
  children?: ReactNode
}

/** A windshield board: flat colour, soft corner, 4cqi padding. Fills the `<At>` it sits in. */
export function Placard({ tone = 'surface', holes = false, className, children }: PlacardProps) {
  return (
    <div className={className ? `kit-placard ${className}` : 'kit-placard'} data-tone={tone} data-holes={holes || undefined}>
      {children}
    </div>
  )
}

export interface StickerProps {
  /** Default `ink`: the story's ink as ground, the board colour as text. */
  tone?: Tone | 'ink-on-board'
  size?: StorySize
  className?: string
  children: ReactNode
}

/** A fare sticker: a pill holding one amount, rank or unit in Anybody 800. Never a sentence. */
export function Sticker({ tone = 'ink-on-board', size = 'body', className, children }: StickerProps) {
  return (
    <span className={className ? `kit-sticker ${className}` : 'kit-sticker'} data-tone={tone} data-size={size}>
      {children}
    </span>
  )
}

/** The tag under a headline figure: one Overpass Mono line saying what it counts. */
export function Tag({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <p className={className ? `kit-tag ${className}` : 'kit-tag'} data-clear>
      {children}
    </p>
  )
}

/** A sentence in Overpass at a story size. Default `lead`. */
export function Line({ size = 'lead', className, children }: { size?: StorySize; className?: string; children: ReactNode }) {
  return (
    <p className={className ? `kit-line ${className}` : 'kit-line'} data-size={size} data-clear>
      {children}
    </p>
  )
}

const CELL_STOPS = [50, 75, 100, 125, 150] as const

/**
 * A count as mechanical counter cells: one cell per digit, divided by
 * hairlines, the digits stretched to fill their cell. `at.roll('[data-counter]', t)`
 * rolls each cell to its digit, last digit first.
 */
export function Counter({ value, size = 'mega', className }: { value: number; size?: StorySize; className?: string }) {
  const digits = Array.from(String(Math.max(0, Math.round(value))), Number)
  const root = useRef<HTMLSpanElement>(null)
  const ruler = useRef<HTMLSpanElement>(null)
  const [fit, setFit] = useState({ stretch: 100, scale: 1 })
  const count = digits.length

  useLayoutEffect(() => {
    const element = root.current
    const zero = ruler.current
    if (!element || !zero) return
    const refit = () => {
      const cell = element.querySelector<HTMLElement>('.kit-cell')
      if (!cell) return
      const style = getComputedStyle(cell)
      const target = cell.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd)
      if (target <= 0) return
      const widths = CELL_STOPS.map((stop) => {
        zero.style.fontStretch = `${stop}%`
        return parseFloat(getComputedStyle(zero).width)
      })
      zero.style.removeProperty('font-stretch')
      const { stretch, scale } = stretchFor(widths, target, CELL_STOPS)
      setFit((old) => (old.stretch === stretch && old.scale === scale ? old : { stretch, scale }))
    }
    refit()
    const observer = new ResizeObserver(refit)
    observer.observe(element)
    document.fonts.addEventListener('loadingdone', refit)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', refit)
    }
  }, [count])

  return (
    <span
      ref={root}
      className={className ? `kit-counter ${className}` : 'kit-counter'}
      data-counter
      data-size={size}
      style={{ '--fit': fit.stretch, '--fit-scale': fit.scale } as CSSProperties}
    >
      <span ref={ruler} className="kit-counter-ruler" aria-hidden="true">
        0
      </span>
      {digits.map((digit, index) => (
        <span key={index} className="kit-cell">
          {/* Final digit on top. Cells that lock later spin through more turns before they reach it. */}
          <span className="kit-cell-strip" data-cell-strip>
            {Array.from({ length: digit + 1 + 10 * Math.min(6, 2 + (digits.length - 1 - index)) }, (_, step) => (
              <span key={step}>{(((digit - step) % 10) + 10) % 10}</span>
            ))}
          </span>
        </span>
      ))}
      <svg className="kit-defs" aria-hidden="true">
        <filter id="kit-roll-blur" x="-10%" y="-30%" width="120%" height="160%">
          <feGaussianBlur stdDeviation="0 3" />
        </filter>
      </svg>
    </span>
  )
}
