/**
 * Livery geometry: the five band patterns of the storyboard as SVG path data
 * for a frame of any size, and the keep-out zone text must stay clear of.
 * Pure, so the story (`Livery`), the legibility pass (`Story`) and the poster
 * (`Poster.livery`) agree on where every band is.
 */

export type LiveryPattern = 'sweep' | 'arc' | 'speed' | 'chevron' | 'rail'
export type BandKind = 'thick' | 'medium' | 'pin'
export type Point = readonly [x: number, y: number]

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
  /** The centre line as a polyline, in frame pixels. */
  points: readonly Point[]
  /** Length of the centre line in frame pixels. */
  length: number
}

export interface LiveryGeometry {
  /** Thick, medium, pinstripe for each set, in drawing order. */
  bands: LiveryBand[]
  /** Unit vector of the pattern's main direction. */
  direction: Point
}

/** Band widths and the gap between bands, in cqi. */
export const BAND_WIDTH: Record<BandKind, number> = { thick: 5, medium: 2.2, pin: 0.7 }
export const BAND_GAP = 1.2
/** Clear ground kept between a band and any text, in cqi. Covers the kick's swell. */
export const KEEP_OUT_MARGIN = 1.5
const KINDS: readonly BandKind[] = ['thick', 'medium', 'pin']
const SET_SPAN = BAND_WIDTH.thick + BAND_WIDTH.medium + BAND_WIDTH.pin + 2 * BAND_GAP

const round = (value: number) => Math.round(value * 100) / 100

/**
 * Where the bands sit, so every pattern leaves the type its room:
 * - `sweep`: its top edge runs from the start edge at y 92% to the end edge at y 70%; the set hangs below it.
 * - `arc`: bulges 12cqi in from the end edge between y 12% and y 53%.
 * - `speed`: three runs from the end edge at y 74–80%, the longest reaching x 54%.
 * - `chevron`: its top edge runs from both edges at y 80% to x 50, y 99%; the set hangs below, into the corners.
 * - `rail`: x 90–99%, full height.
 *
 * @param width  Frame inline size in px (100cqi).
 * @param height Frame block size in px (100cqb).
 * @param sets   1, or 2 for a second set stacked beyond the first.
 */
export function liveryGeometry(pattern: LiveryPattern, width: number, height: number, sets = 1): LiveryGeometry {
  const u = width / 100
  // Bands run past the frame edge so their ends and travelling cuts enter from outside.
  const over = 14 * u
  const bands: LiveryBand[] = []
  let direction: Point = [0, 1]

  for (let set = 0; set < sets; set++) {
    let edge = set * (SET_SPAN + 2 * BAND_GAP)
    KINDS.forEach((kind, index) => {
      const size = BAND_WIDTH[kind]
      // Distance from the pattern's reference line to this band's centre line.
      const o = (edge + size / 2) * u
      edge += size + BAND_GAP
      let points: Point[]
      let d: string | undefined
      switch (pattern) {
        case 'sweep': {
          const dx = width
          const dy = -0.22 * height
          const length = Math.hypot(dx, dy)
          const [ux, uy] = [dx / length, dy / length]
          // Normal pointing down, away from the type.
          const [nx, ny] = [-uy, ux]
          direction = [ux, uy]
          points = [
            [-ux * over + nx * o, 0.92 * height - uy * over + ny * o],
            [width + ux * over + nx * o, 0.7 * height + uy * over + ny * o],
          ]
          break
        }
        case 'arc': {
          const cx = width + 2 * u
          const cy = 0.325 * height
          const rx = 14 * u - o
          const ry = 0.205 * height - o
          direction = [0, 1]
          points = Array.from({ length: 33 }, (_, step): Point => {
            const angle = -Math.PI / 2 + (Math.PI * step) / 32
            return [cx - rx * Math.cos(angle), cy + ry * Math.sin(angle)]
          })
          d = `M${round(cx)} ${round(cy - ry)}A${round(rx)} ${round(ry)} 0 0 0 ${round(cx)} ${round(cy + ry)}`
          break
        }
        case 'speed': {
          const run = { thick: 0.34, medium: 0.46, pin: 0.24 }[kind] * width
          const y = 0.74 * height + o
          direction = [-1, 0]
          points = [
            [width + over, y],
            [width - run, y],
          ]
          break
        }
        case 'chevron': {
          const ax = 0.5 * width
          const ay = 0.19 * height
          const length = Math.hypot(ax, ay)
          // Lower each band so the bands stay `o` apart measured across the arm.
          const drop = (o * length) / ax
          const k = over / length
          direction = [0, -1]
          points = [
            [-ax * k, 0.8 * height + drop - ay * k],
            [ax, 0.99 * height + drop],
            [width + ax * k, 0.8 * height + drop - ay * k],
          ]
          break
        }
        case 'rail': {
          const x = 0.99 * width - o
          direction = [0, 1]
          points = [
            [x, -over],
            [x, height + over],
          ]
          break
        }
      }
      let length = 0
      for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
      const first = index % 2 === 0 ? 'a' : 'b'
      bands.push({
        kind,
        set,
        d: d ?? points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${round(x)} ${round(y)}`).join(''),
        width: round(size * u),
        stripe: set % 2 === 0 ? first : first === 'a' ? 'b' : 'a',
        points,
        length,
      })
    })
  }
  return { bands, direction }
}

/** A disc no text may enter: a point on a band's centre line with the band's half width plus the margin. */
export interface Blocker {
  x: number
  y: number
  r: number
}

/** The keep-out zone of a livery as discs along its bands, `margin` px wider than the paint. */
export function liveryBlockers(geometry: LiveryGeometry, margin: number): Blocker[] {
  const blockers: Blocker[] = []
  for (const band of geometry.bands) {
    const r = band.width / 2 + margin
    // Close enough together that the scallops between discs stay under a tenth of the radius.
    const spacing = r * 0.6
    for (let i = 1; i < band.points.length; i++) {
      const [ax, ay] = band.points[i - 1]
      const [bx, by] = band.points[i]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / spacing))
      for (let step = i === 1 ? 0 : 1; step <= steps; step++) {
        blockers.push({ x: ax + ((bx - ax) * step) / steps, y: ay + ((by - ay) * step) / steps, r })
      }
    }
  }
  return blockers
}

export interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * The part of a text box's inline range that no band crosses. A band on the
 * end side of the box's centre pulls the end edge in, one on the start side
 * pushes the start edge out.
 */
export function clearRange(blockers: readonly Blocker[], box: Box): { left: number; right: number } {
  const centre = (box.left + box.right) / 2
  let { left, right } = box
  for (const { x, y, r } of blockers) {
    const dy = y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0
    if (dy >= r) continue
    const reach = Math.sqrt(r * r - dy * dy)
    if (x + reach <= box.left || x - reach >= box.right) continue
    if (x >= centre) right = Math.min(right, x - reach)
    else left = Math.max(left, x + reach)
  }
  return { left, right: Math.max(left, right) }
}

/** The narrowest a text box may be squeezed, as a share of its own width. Below it the layout is at fault. */
export const MIN_CLEAR_SHARE = 0.4
