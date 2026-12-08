import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
// The pure module, not the kit's index: that one brings GSAP into the first paint.
import { BAND_GAP, BAND_WIDTH, type BandKind } from '../stories/kit/livery-paths'

const KINDS: readonly BandKind[] = ['thick', 'medium', 'pin']
/** Each band's centre line below the sweep's top line, in units: thick, medium, pinstripe, a gap apart. */
const BANDS = KINDS.map((kind, index) => ({
  kind,
  centre: KINDS.slice(0, index).reduce((above, other) => above + BAND_WIDTH[other] + BAND_GAP, BAND_WIDTH[kind] / 2),
  stripe: index % 2 === 0 ? 'a' : 'b',
}))
/** A story's unit is a hundredth of its frame's width; capped so the bands do not outgrow a wide page. */
const MAX_UNIT = 8
/** How far the set drifts each way along its own direction, in units. */
const DRIFT = 2

interface LiveryProps {
  /** `soft`: stripes mixed toward the ground, still. `full`: stripe colours, drifting. */
  tone: 'soft' | 'full'
}

/**
 * The `sweep` livery behind a ticket screen, with the viewport as its frame:
 * from the start edge at y 92% to the end edge at y 70%, the set hanging
 * below that line. The band set is the story kit's (`BAND_WIDTH`, `BAND_GAP`);
 * the path is drawn here because the kit's `liveryGeometry` cuts every band
 * clear of the player chrome, which a page does not have.
 */
export function Livery({ tone }: LiveryProps) {
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))

  useLayoutEffect(() => {
    const element = svg.current
    if (!element) return
    const read = () => {
      const { clientWidth: width, clientHeight: height } = element
      if (width > 0 && height > 0) setSize((old) => (old.width === width && old.height === height ? old : { width, height }))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { width, height } = size
  const unit = Math.min(width / 100, MAX_UNIT)
  const rise = -0.22 * height
  const length = Math.hypot(width, rise)
  const [ux, uy] = [width / length, rise / length]
  // Past both edges, so the round caps stay out of sight.
  const over = 14 * unit

  return (
    <svg className="livery" ref={svg} data-tone={tone} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
      <g className="livery-set" style={{ '--drift-x': `${ux * DRIFT * unit}px`, '--drift-y': `${uy * DRIFT * unit}px` } as CSSProperties}>
        {BANDS.map(({ kind, centre, stripe }) => {
          // Along the normal (-uy, ux), which points down, away from the page's content.
          const offset = centre * unit
          return (
            <line
              key={kind}
              x1={-ux * over - uy * offset}
              y1={0.92 * height - uy * over + ux * offset}
              x2={width + ux * over - uy * offset}
              y2={0.7 * height + uy * over + ux * offset}
              strokeWidth={BAND_WIDTH[kind] * unit}
              data-stripe={stripe}
            />
          )
        })}
      </g>
    </svg>
  )
}
