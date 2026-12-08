import { useContext, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { StorySlotContext } from '../types'
import { chromeZones, liveryGeometry, paintArea, type BandKind, type LiveryPattern } from './livery-paths'

export interface LiveryProps {
  pattern: LiveryPattern
  /** 2 stacks a second set beyond the first (`total-spent`'s last milestone). Default 1. */
  sets?: 1 | 2
  /** Tells two liveries in one story apart: `[data-livery="second"]`. */
  name?: string
}

/**
 * Length of a travelling cut and how far apart cuts are, in cqi; loops of
 * `--duration-drift` per period. Sparse on purpose: about one cut in view per
 * band, so two stacked sets still read as bands and not as dashes.
 */
const CUT: Record<BandKind, { length: number; every: number; speed: number }> = {
  thick: { length: 2.6, every: 62, speed: 2.4 },
  medium: { length: 2, every: 47, speed: 3.6 },
  pin: { length: 1.6, every: 36, speed: 5 },
}

/**
 * The background art: a set of parallel bands (thick, medium, pinstripe) in
 * the theme's two stripe colours, along one of the five storyboard patterns.
 *
 * It never stops moving while the story plays, and never leaves its own
 * footprint, so text placed clear of it stays clear:
 * - draw-in: the story timeline (`at.draw()`, automatic at 0.2 unless the
 *   story asks for `livery: 'manual'`), over `--duration-stripe`;
 * - travel: cuts in each band run along its path for the whole story, every
 *   band at its own speed and neighbours in opposite directions; a second
 *   set runs faster than the first;
 * - kick: `at.kick(time)` swells the bands and sends the cuts surging.
 *
 * Travel pauses with the player; under reduced motion the bands are solid and still.
 *
 * Bands are `[data-livery-band="thick|medium|pin"][data-livery-set="0|1"]`,
 * so a story can draw them one at a time. `<Story livery="…">` mounts one
 * for you; mount another yourself for a second pattern. `Story` keeps kit
 * text out of every livery it contains.
 */
export function Livery({ pattern, sets = 1, name }: LiveryProps) {
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ width: 360, height: 640 })
  const shareBar = useContext(StorySlotContext)?.shareBar ?? true
  const clip = useId()

  useLayoutEffect(() => {
    const element = svg.current
    if (!element) return
    const read = () => {
      // Layout size, not a client rect: the frame may be mid-transform.
      const width = element.clientWidth
      const height = element.clientHeight
      if (width > 0 && height > 0) setSize((old) => (old.width === width && old.height === height ? old : { width, height }))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { bands, direction } = useMemo(() => liveryGeometry(pattern, size.width, size.height, sets), [pattern, size, sets])
  // No band is painted behind the player chrome: the top band is cut straight, the share bar around its pill.
  const area = useMemo(() => paintArea(size.width, size.height, chromeZones(size.width, size.height, shareBar)), [size, shareBar])
  const u = size.width / 100

  return (
    <svg
      ref={svg}
      className="kit-livery"
      data-livery={name ?? pattern}
      data-pattern={pattern}
      data-sets={sets}
      viewBox={`0 0 ${size.width} ${size.height}`}
      aria-hidden="true"
    >
      <clipPath id={clip} clipPathUnits="userSpaceOnUse">
        <path d={area} clipRule="evenodd" />
      </clipPath>
      <g className="kit-livery-drift" clipPath={`url(#${clip})`}>
        <g data-livery-kick data-dx={direction[0]} data-dy={direction[1]}>
          {bands.map((band, index) => {
            const cut = CUT[band.kind]
            const period = 1 / Math.max(1, Math.round(band.length / (cut.every * u)))
            const length = Math.min(period / 2, (cut.length * u) / band.length)
            const style = {
              '--w': `${band.width}px`,
              '--cut': length,
              '--cut-gap': period - length,
              // Neighbouring bands run in opposite directions.
              '--cut-to': index % 2 === 0 ? -period : period,
              '--cut-time': `calc(var(--duration-drift) / ${cut.speed * (band.set === 0 ? 1 : 1.4)})`,
            } as CSSProperties
            return (
              <g key={`${band.set}-${band.kind}`} style={style}>
                <path
                  d={band.d}
                  pathLength={1}
                  strokeWidth={band.width}
                  data-livery-band={band.kind}
                  data-livery-set={band.set}
                  data-stripe={band.stripe}
                />
                <path d={band.d} pathLength={1} data-livery-cut={band.kind} data-livery-set={band.set} />
              </g>
            )
          })}
        </g>
      </g>
    </svg>
  )
}
