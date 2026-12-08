import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { liveryGeometry, type LiveryPattern } from './livery-paths'

export interface LiveryProps {
  pattern: LiveryPattern
  /** 2 stacks a second set beyond the first (`total-spent`'s last milestone). Default 1. */
  sets?: 1 | 2
  /** Tells two liveries in one story apart: `[data-livery="second"]`. */
  name?: string
}

/**
 * The background art: a set of parallel bands (thick, medium, pinstripe) in
 * the theme's two stripe colours, along one of the five storyboard patterns.
 *
 * Motion comes from three places, all stopped while the player is paused:
 * - draw-in: the story timeline (`at.draw()`, automatic at 0.2 unless the
 *   story asks for `livery: 'manual'`), over `--duration-stripe`;
 * - drift: a CSS loop of ±2cqi along the pattern's direction;
 * - kick: `at.kick(time)` on the story timeline.
 *
 * Bands are `[data-livery-band="thick|medium|pin"][data-livery-set="0|1"]`,
 * so a story can draw them one at a time. `<Story livery="…">` mounts one
 * for you; mount another yourself for a second pattern.
 */
export function Livery({ pattern, sets = 1, name }: LiveryProps) {
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ width: 360, height: 640 })

  useLayoutEffect(() => {
    const element = svg.current
    if (!element) return
    const read = () => {
      const { width, height } = element.getBoundingClientRect()
      if (width > 0 && height > 0) setSize((old) => (old.width === width && old.height === height ? old : { width, height }))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { bands, direction } = useMemo(() => liveryGeometry(pattern, size.width, size.height, sets), [pattern, size, sets])

  return (
    <svg ref={svg} className="kit-livery" data-livery={name ?? pattern} viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
      <g className="kit-livery-drift" style={{ '--livery-dx': direction[0], '--livery-dy': direction[1] } as CSSProperties}>
        <g data-livery-kick data-dx={direction[0]} data-dy={direction[1]}>
          {bands.map((band) => (
            <path
              key={`${band.set}-${band.kind}`}
              d={band.d}
              pathLength={1}
              strokeWidth={band.width}
              data-livery-band={band.kind}
              data-livery-set={band.set}
              data-stripe={band.stripe}
            />
          ))}
        </g>
      </g>
    </svg>
  )
}
