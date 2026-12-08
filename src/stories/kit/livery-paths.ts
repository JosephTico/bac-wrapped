/**
 * Livery geometry: the five band patterns of the storyboard as SVG path data
 * for a frame of any size. Pure, so the story (`Livery`) and the poster
 * (`Poster.livery`) draw the same bands.
 */

export type LiveryPattern = 'sweep' | 'arc' | 'speed' | 'chevron' | 'rail'
export type BandKind = 'thick' | 'medium' | 'pin'

export interface LiveryBand {
  kind: BandKind
  /** 0 for the first set, 1 for a second set stacked beyond it. */
  set: number
  /** Path data in frame pixels, drawn from where the band enters the frame. */
  d: string
  /** Stroke width in frame pixels. */
  width: number
  /** Which of the theme's two stripe colours. */
  stripe: 'a' | 'b'
}

export interface LiveryGeometry {
  /** Thick, medium, pinstripe for each set, in drawing order. */
  bands: LiveryBand[]
  /** Unit vector along which the set drifts and kicks. */
  direction: readonly [number, number]
}

/** Band widths and the gap between bands, in cqi. */
export const BAND_WIDTH: Record<BandKind, number> = { thick: 5, medium: 2.2, pin: 0.7 }
export const BAND_GAP = 1.2
const KINDS: readonly BandKind[] = ['thick', 'medium', 'pin']
const SET_SPAN = BAND_WIDTH.thick + BAND_WIDTH.medium + BAND_WIDTH.pin + 2 * BAND_GAP

const round = (value: number) => Math.round(value * 100) / 100

/**
 * @param width  Frame inline size in px (100cqi).
 * @param height Frame block size in px (100cqb).
 * @param sets   1, or 2 for a second set stacked beyond the first.
 */
export function liveryGeometry(pattern: LiveryPattern, width: number, height: number, sets = 1): LiveryGeometry {
  const u = width / 100
  // Bands run past the frame edge so a drift or a kick never shows an end.
  const over = 14 * u
  const bands: LiveryBand[] = []
  let direction: readonly [number, number] = [0, 1]

  for (let set = 0; set < sets; set++) {
    // A chevron's second set nests outside the first, in the bottom corners, so the type above stays clear.
    const outward = pattern === 'chevron' && set > 0
    let edge = outward ? 2 * BAND_GAP : set * (SET_SPAN + 2 * BAND_GAP)
    KINDS.forEach((kind, index) => {
      const size = BAND_WIDTH[kind]
      // Distance from the first set's outer edge to this band's centre line.
      const o = (outward ? -1 : 1) * (edge + size / 2) * u
      edge += size + BAND_GAP
      let d: string
      switch (pattern) {
        case 'sweep': {
          const dx = width
          const dy = -0.22 * height
          const length = Math.hypot(dx, dy)
          const [ux, uy] = [dx / length, dy / length]
          // Normal pointing down, away from the type.
          const [nx, ny] = [-uy, ux]
          direction = [ux, uy]
          d = `M${round(-ux * over + nx * o)} ${round(0.92 * height - uy * over + ny * o)}L${round(width + ux * over + nx * o)} ${round(0.7 * height + uy * over + ny * o)}`
          break
        }
        case 'arc': {
          const cx = width + 2 * u
          const cy = 0.36 * height
          // 12cqi into the frame at its widest: past that it would run behind gutter-to-gutter type.
          const rx = 14 * u - o
          const ry = 0.24 * height - o
          direction = [0, 1]
          d = `M${round(cx)} ${round(cy - ry)}A${round(rx)} ${round(ry)} 0 0 0 ${round(cx)} ${round(cy + ry)}`
          break
        }
        case 'speed': {
          const run = { thick: 0.46, medium: 0.64, pin: 0.34 }[kind] * width
          const y = 0.74 * height + o
          direction = [-1, 0]
          d = `M${round(width + over)} ${round(y)}L${round(width - run)} ${round(y)}`
          break
        }
        case 'chevron': {
          const ax = 0.5 * width
          const ay = 0.19 * height
          const length = Math.hypot(ax, ay)
          // Lift each band so the bands stay `o` apart measured across the arm.
          const lift = (o * length) / ax
          const k = over / length
          const tip = 0.99 * height - lift
          const end = 0.8 * height - lift - ay * k
          direction = [0, -1]
          d = `M${round(-ax * k)} ${round(end)}L${round(ax)} ${round(tip)}L${round(width + ax * k)} ${round(end)}`
          break
        }
        case 'rail': {
          const x = 0.99 * width - o
          direction = [0, 1]
          d = `M${round(x)} ${round(-over)}L${round(x)} ${round(height + over)}`
          break
        }
      }
      const first = index % 2 === 0 ? 'a' : 'b'
      bands.push({ kind, set, d, width: round(size * u), stripe: set % 2 === 0 ? first : first === 'a' ? 'b' : 'a' })
    })
  }
  return { bands, direction }
}
