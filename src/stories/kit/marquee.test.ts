import { describe, expect, it } from 'vitest'
import { distanceOf, MARQUEE, marqueeSequence, overflowOf, passPlan, travelMs, type MarqueeStep } from './marquee-rules'

describe('a marquee line', () => {
  it('does not run when its text fits, or misses by a rounding pixel', () => {
    expect(overflowOf(200, 200)).toBe(0)
    expect(overflowOf(200.6, 200)).toBe(0)
    expect(overflowOf(260, 200)).toBe(60)
    expect(distanceOf(200.6, 200, 16)).toBe(0)
  })

  it('travels its own width and the gap, so its copy lands where it started', () => {
    expect(distanceOf(260, 200, 16)).toBe(260 + MARQUEE.gap * 16)
  })

  it('travels at the same reading speed whatever its length', () => {
    const short = travelMs(60, 16)
    const long = travelMs(240, 16)
    expect(long).toBeCloseTo(short * 4, 6)
    expect(60 / (short / 1000)).toBeCloseTo(16 * MARQUEE.speed, 6)
  })

  it('reads larger type faster in pixels and the same in characters', () => {
    expect(travelMs(120, 32)).toBeCloseTo(travelMs(60, 16), 6)
  })
})

describe('a pass of a group', () => {
  const lines = [
    { distance: 288, fontSize: 16 },
    { distance: 0, fontSize: 16 },
    { distance: 336, fontSize: 16 },
  ]

  it('rests three seconds, lets every line leave together, and is over when the longest has landed', () => {
    const plan = passPlan(lines)
    expect(plan?.leave).toBe(3000)
    expect(plan?.landed).toBeCloseTo(3000 + travelMs(336, 16), 6)
    expect(plan?.travel[0]).toBeLessThan(plan?.travel[2] ?? 0)
  })

  it('does not happen when nothing overflows', () => {
    expect(passPlan([{ distance: 0, fontSize: 16 }])).toBeNull()
    expect(passPlan([])).toBeNull()
  })
})

const BOX = 200
const FONT = 16

/**
 * A page wound by hand: every line is in a box of 200px at 16px type, and
 * rests and travels are steps that only `tick` moves on, a millisecond at a time.
 */
function page(widths: Record<string, number>) {
  interface Wound extends MarqueeStep {
    left: number
    paused: boolean
    done?: () => void
    line?: string
  }
  let steps: Wound[] = []
  let now = 0
  const log = {
    /** When each line left and landed, ms. */
    left: [] as [string, number][],
    landed: [] as [string, number][],
    rests: 0,
    phase: null as 'rest' | 'go' | null,
    /** The lines that have a copy: the ones that run. */
    copies: [] as readonly string[],
    everHadCopy: new Set<string>(),
  }
  const add = (left: number, extra: Partial<Wound>): Wound => {
    const step: Wound = {
      left,
      paused: false,
      ...extra,
      pause: () => void (step.paused = true),
      play: () => void (step.paused = false),
      cancel: () => void (steps = steps.filter((other) => other !== step)),
    }
    steps.push(step)
    return step
  }
  const sequence = marqueeSequence<string>({
    measure: () => Object.entries(widths).map(([line, width]) => ({ line, distance: distanceOf(width, BOX, FONT), fontSize: FONT })),
    rest: (ms, done) => (log.rests++, add(ms, { done })),
    travel: (line, _distance, ms) => (log.left.push([line, now]), add(ms, { line })),
    show: (phase, lines) => {
      log.phase = phase
      log.copies = lines
      for (const line of lines) log.everHadCopy.add(line)
    },
  })
  /** The ends of rests that have run out and not been heard yet, as an animation's `finish` is: an event that comes later. */
  let unheard: (() => void)[] = []
  const hear = () => {
    const ends = unheard
    unheard = []
    for (const end of ends) end()
  }
  /** Moves every step that is not paused on by `ms`. `heard: false` leaves the last ends unheard. */
  const tick = (ms: number, heard = true) => {
    for (let t = 0; t < ms; t++) {
      now += 1
      for (const step of [...steps]) {
        if (step.paused || !steps.includes(step) || step.left <= 0) continue
        step.left -= 1
        if (step.left > 0) continue
        steps = steps.filter((other) => other !== step)
        if (step.line) log.landed.push([step.line, now])
        else if (step.done) unheard.push(step.done)
      }
      if (heard || t < ms - 1) hear()
    }
  }
  return { sequence, log, tick, hear, moving: () => steps.some((step) => step.line && !step.paused && step.left > 0) }
}

/** `short` travels 288px in 6 s and `long` 336px in 7 s; `fits` is narrower than the box. */
const LIST = { short: 248, fits: 150, long: 296 }
const SHORT = 6000
const LONG = 7000

describe('the passes of a group', () => {
  it('gives a name that fits no copy and no distance', () => {
    const { sequence, log, tick } = page(LIST)
    sequence.set('on')
    tick(60_000)
    expect(log.everHadCopy.has('fits')).toBe(false)
    expect(log.left.some(([line]) => line === 'fits')).toBe(false)
    expect([...log.everHadCopy].sort()).toEqual(['long', 'short'])
  })

  it('starts nothing at all when every name fits', () => {
    const { sequence, log } = page({ fits: 150, other: 200 })
    sequence.set('on')
    expect(log.rests).toBe(0)
    expect(log.phase).toBeNull()
    expect(log.copies).toEqual([])
  })

  it('rests three seconds at the start, and nowhere else', () => {
    const { sequence, log, tick, moving } = page({ long: 296 })
    sequence.set('on')
    tick(MARQUEE.rest - 1)
    expect(moving()).toBe(false)
    tick(1)
    expect(log.left).toEqual([['long', 3000]])
    // It moves for the whole of its travel: no stop at its far end.
    tick(LONG - 1)
    expect(moving()).toBe(true)
    tick(1)
    expect(log.landed).toEqual([['long', 3000 + LONG]])
    expect(moving()).toBe(false)
    // Landed is the rest of the next pass.
    tick(MARQUEE.rest)
    expect(log.left[1]).toEqual(['long', 3000 + LONG + 3000])
  })

  it('lets the lines leave together, land at their own times, and leave again only after the last has landed and the rest has passed', () => {
    const { sequence, log, tick } = page(LIST)
    sequence.set('on')
    tick(3000 + LONG + 3000)
    expect(log.left).toEqual([
      ['short', 3000],
      ['long', 3000],
      ['short', 3000 + LONG + 3000],
      ['long', 3000 + LONG + 3000],
    ])
    expect(log.landed).toEqual([
      ['short', 3000 + SHORT],
      ['long', 3000 + LONG],
    ])
  })

  it('goes on for as long as the story plays', () => {
    const { sequence, log, tick } = page({ long: 296 })
    sequence.set('on')
    tick(10 * (MARQUEE.rest + LONG))
    expect(log.landed).toHaveLength(10)
  })

  it('starts when a cut name comes into view, and on a new visit', () => {
    const widths: Record<string, number> = { fits: 150 }
    const { sequence, log, tick } = page(widths)
    sequence.set('on')
    tick(10_000)
    expect(log.left).toHaveLength(0)
    widths.long = 296
    sequence.entered()
    tick(MARQUEE.rest)
    expect(log.left).toHaveLength(1)
    sequence.set('off')
    sequence.set('on')
    tick(MARQUEE.rest)
    expect(log.left).toHaveLength(2)
  })

  it('starts when the story plays again, if its lines came while it was stopped', () => {
    const { sequence, log, tick } = page({ long: 296 })
    // A panel opened while the player was paused.
    sequence.set('paused')
    tick(10_000)
    expect(log.left).toHaveLength(0)
    sequence.set('on')
    tick(MARQUEE.rest)
    expect(log.left).toEqual([['long', 10_000 + MARQUEE.rest]])
  })

  it('does not advance while the story is stopped, and goes on from where it was', () => {
    const { sequence, log, tick, moving } = page({ long: 296 })
    sequence.set('on')
    tick(MARQUEE.rest + 500)
    expect(moving()).toBe(true)
    sequence.set('paused')
    tick(60_000)
    expect(moving()).toBe(false)
    expect(log.landed).toHaveLength(0)
    expect(log.phase).toBe('go')
    sequence.set('on')
    tick(LONG - 500)
    expect(log.landed).toEqual([['long', MARQUEE.rest + 60_000 + LONG]])
  })

  it('does not count a stopped story towards the rest', () => {
    const { sequence, log, tick } = page({ long: 296 })
    sequence.set('on')
    tick(1000)
    sequence.set('paused')
    tick(60_000)
    sequence.set('on')
    tick(1999)
    expect(log.left).toHaveLength(0)
    tick(1)
    expect(log.left).toHaveLength(1)
  })

  it('starts nothing while the story is stopped, even when it stopped as a rest was ending', () => {
    const { sequence, log, tick, hear, moving } = page({ long: 296 })
    sequence.set('on')
    // The rest has run out; the share sheet opens before its end is heard. The travel that follows must not leave.
    tick(MARQUEE.rest, false)
    sequence.set('paused')
    hear()
    tick(60_000)
    expect(moving()).toBe(false)
    expect(log.landed).toHaveLength(0)
    sequence.set('on')
    tick(LONG)
    expect(log.landed).toHaveLength(1)
  })

  it('puts every name back, without its copy, when the story is left', () => {
    const { sequence, log, tick, moving } = page({ long: 296 })
    sequence.set('on')
    tick(MARQUEE.rest + 500)
    expect(log.copies).toEqual(['long'])
    sequence.set('off')
    expect(log.phase).toBeNull()
    expect(log.copies).toEqual([])
    expect(moving()).toBe(false)
    tick(60_000)
    expect(log.left).toHaveLength(1)
  })
})
