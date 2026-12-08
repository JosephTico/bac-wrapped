import { describe, expect, it } from 'vitest'
import { chromeZones, clearRange, inZone, KEEP_OUT_MARGIN, liveryBlockers, liveryGeometry, paintArea, type Blocker, type LiveryPattern } from './livery-paths'

/** Every pattern. A new one added to `LiveryPattern` must be listed here to compile. */
const PATTERNS = Object.keys({ sweep: 0, arc: 0, speed: 0, chevron: 0, rail: 0 } satisfies Record<LiveryPattern, 0>) as LiveryPattern[]
/**
 * Frames the player can show: the narrowest phone, a tall phone (the stage is
 * the screen, not 9:16), the owner's desktop window, the poster's 9:16 and
 * the widest desktop frame.
 */
const FRAMES = [
  [320, 568],
  [390, 844],
  [870, 1547],
  [1080, 1920],
  [1200, 2133],
] as const

interface ChromeBox {
  name: string
  left: number
  right: number
  top: number
  bottom: number
}

/** The chrome as `player.css` lays it out, in px. Written from the storyboard, not from `chromeZones`. */
function chromeBoxes(width: number, height: number, shareBar: boolean): ChromeBox[] {
  const u = width / 100
  const v = height / 100
  const boxes = [
    { name: 'route line', left: 6 * u, right: 94 * u, top: 3 * v, bottom: 3 * v + 3 },
    { name: 'wordmark', left: 6 * u, right: 60 * u, top: 5.5 * v, bottom: 8.5 * v },
    // A 44px target centred on y 7%, its icon ending at the gutter.
    { name: 'close button', left: 94 * u - 34, right: 94 * u + 10, top: 7 * v - 22, bottom: 7 * v + 22 },
  ]
  if (shareBar) boxes.push({ name: 'share bar', left: 6 * u, right: 94 * u, top: 88 * v, bottom: 88 * v + Math.max(7 * v, 44) })
  return boxes
}

/** Whether a box is a pill: its corners are not part of it. */
const inBox = (box: ChromeBox, x: number, y: number) => {
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) return false
  if (box.name !== 'share bar') return true
  const r = (box.bottom - box.top) / 2
  const dx = Math.max(box.left + r - x, x - (box.right - r), 0)
  return dx * dx + (y - (box.top + r)) ** 2 <= r * r || dx === 0
}

describe('livery and the player chrome', () => {
  it.each(PATTERNS)('%s is never painted behind the route line, wordmark, close button or share bar', (pattern) => {
    for (const [width, height] of FRAMES) {
      const zones = chromeZones(width, height, true)
      const boxes = chromeBoxes(width, height, true)
      for (const band of liveryGeometry(pattern, width, height, 2).bands) {
        // The band at the peak of a kick, sampled across its width and along its length.
        const half = (band.width * 1.35) / 2
        for (let i = 1; i < band.points.length; i++) {
          const [ax, ay] = band.points[i - 1]
          const [bx, by] = band.points[i]
          const length = Math.hypot(bx - ax, by - ay) || 1
          const [nx, ny] = [-(by - ay) / length, (bx - ax) / length]
          const steps = Math.max(1, Math.ceil(length / 3))
          for (let step = 0; step <= steps; step++) {
            for (const across of [-1, -0.5, 0, 0.5, 1]) {
              const x = ax + ((bx - ax) * step) / steps + nx * half * across
              const y = ay + ((by - ay) * step) / steps + ny * half * across
              const box = boxes.find((candidate) => inBox(candidate, x, y))
              if (!box) continue
              const painted = !zones.some((zone) => inZone(zone, x, y))
              expect(painted, `${pattern} paints behind the ${box.name} at ${width}×${height}`).toBe(false)
            }
          }
        }
      }
    }
  })

  it('leaves the share bar zone out on a story without a share bar', () => {
    expect(chromeZones(1000, 1778, false)).toHaveLength(1)
    expect(chromeZones(1000, 1778, true)).toHaveLength(2)
  })

  it('cuts the top band straight across and the share bar as a pill with a margin', () => {
    const [top, share] = chromeZones(1000, 1778)
    expect(top.radius).toBe(0)
    expect(inZone(top, 500, 190)).toBe(true)
    expect(inZone(top, 500, 200)).toBe(false)
    // 15px of ground around the bar; its corners stay painted.
    expect(inZone(share, 500, 0.88 * 1778 - 14)).toBe(true)
    expect(inZone(share, 500, 0.88 * 1778 - 16)).toBe(false)
    expect(inZone(share, share.left + 4, share.top + 4)).toBe(false)
    // Bands still show beside and below it.
    expect(inZone(share, 975, 0.9 * 1778)).toBe(false)
    expect(inZone(share, 500, 0.97 * 1778)).toBe(false)
  })

  it('grows the top band on a small frame, where the 44px close button reaches lower', () => {
    const [small] = chromeZones(320, 568)
    expect(small.bottom).toBeGreaterThan(0.11 * 568)
    expect(small.bottom).toBeGreaterThanOrEqual(0.07 * 568 + 22)
  })

  it('draws the paint area as one outer box with a closed hole per zone', () => {
    const path = paintArea(1000, 1778, chromeZones(1000, 1778))
    expect(path.match(/M/g)).toHaveLength(3)
    expect(path.match(/Z/g)).toHaveLength(3)
    expect(path).not.toMatch(/NaN|Infinity/)
  })
})

// A 9:16 frame where 1cqi is 10px.
const W = 1000
const H = 1778
const zone = (pattern: LiveryPattern, sets = 1) => liveryBlockers(liveryGeometry(pattern, W, H, sets), KEEP_OUT_MARGIN * 10)
const row = (top: number, bottom: number) => ({ top: (top * H) / 100, bottom: (bottom * H) / 100, left: 60, right: 940 })

describe('clearRange', () => {
  const disc: Blocker = { x: 800, y: 100, r: 50 }

  it('leaves a box alone when no band reaches its rows', () => {
    expect(clearRange([disc], { top: 200, bottom: 260, left: 60, right: 940 })).toEqual({ left: 60, right: 940 })
  })

  it('pulls the end edge in for a band on the end side', () => {
    expect(clearRange([disc], { top: 80, bottom: 120, left: 60, right: 940 })).toEqual({ left: 60, right: 750 })
  })

  it('pushes the start edge out for a band on the start side', () => {
    expect(clearRange([{ x: 150, y: 100, r: 50 }], { top: 80, bottom: 120, left: 60, right: 940 })).toEqual({ left: 200, right: 940 })
  })

  it('takes only the part of a disc that reaches into the rows', () => {
    // The box starts 30px under the disc's centre: the chord there is 40px either side.
    expect(clearRange([disc], { top: 130, bottom: 190, left: 60, right: 940 }).right).toBe(760)
  })

  it('never returns an inverted range', () => {
    const range = clearRange([{ x: 520, y: 100, r: 600 }], { top: 80, bottom: 120, left: 60, right: 940 })
    expect(range.right).toBeGreaterThanOrEqual(range.left)
  })
})

describe('livery keep-out', () => {
  it('leaves the whole width free above every pattern that lives at the foot of the frame', () => {
    for (const pattern of ['sweep', 'speed', 'chevron'] as const) {
      expect(clearRange(zone(pattern, 2), row(12, 68))).toEqual({ left: 60, right: 940 })
    }
  })

  it('keeps text beside the arc out of its bulge, and frees it again below y 54%', () => {
    const beside = clearRange(zone('arc'), row(30, 40))
    expect(beside.left).toBe(60)
    expect(beside.right).toBeLessThan(880)
    expect(beside.right).toBeGreaterThan(820)
    expect(clearRange(zone('arc'), row(54, 60))).toEqual({ left: 60, right: 940 })
  })

  it('ends every line short of the rail', () => {
    const range = clearRange(zone('rail'), row(20, 24))
    expect(range.right).toBeLessThan(900)
    expect(range.right).toBeGreaterThan(860)
  })

  it('narrows text from both sides as it goes down into the chevron', () => {
    const high = clearRange(zone('chevron', 2), row(81, 83))
    const low = clearRange(zone('chevron', 2), row(90, 92))
    expect(high.right - high.left).toBeGreaterThan(700)
    expect(low.right - low.left).toBeLessThan(high.right - high.left)
    // Symmetric about the centre line.
    expect(low.left - 60).toBeCloseTo(940 - low.right, 0)
  })

  it('frees the end of a row once the sweep has passed under it', () => {
    // At y 89% the bands cross near the start edge and the end of the row is clear ground.
    const range = clearRange(zone('sweep'), row(89, 92))
    expect(range.right).toBe(940)
    expect(range.left).toBeGreaterThan(300)
  })
})
