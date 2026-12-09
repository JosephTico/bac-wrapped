import { describe, expect, it } from 'vitest'
import { MARQUEE, marqueeSequence, overflowOf, passPlan, travelMs, type MarqueeStep } from './marquee-rules'

describe('a marquee line', () => {
  it('does not run when its text fits, or misses by a rounding pixel', () => {
    expect(overflowOf(200, 200)).toBe(0)
    expect(overflowOf(200.6, 200)).toBe(0)
    expect(overflowOf(260, 200)).toBe(60)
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
    { overflow: 60, fontSize: 16 },
    { overflow: 0, fontSize: 16 },
    { overflow: 180, fontSize: 16 },
  ]

  it('lets every line leave together and resets them together, after the longest has rested at its end', () => {
    const plan = passPlan(lines)
    expect(plan?.leave).toBe(MARQUEE.restStart)
    expect(plan?.reset).toBeCloseTo(MARQUEE.restStart + travelMs(180, 16) + MARQUEE.restEnd, 6)
    expect(plan?.travel[0]).toBeLessThan(plan?.travel[2] ?? 0)
  })

  it('gives a line that fits nothing to do', () => {
    expect(passPlan(lines)?.travel[1]).toBe(0)
  })

  it('does not happen when nothing overflows', () => {
    expect(passPlan([{ overflow: 0, fontSize: 16 }])).toBeNull()
    expect(passPlan([])).toBeNull()
  })

  it('moves for longer than five seconds only within a limit of passes', () => {
    expect(MARQUEE.passes).toBeLessThanOrEqual(3)
  })
})

/** A page wound by hand: rests and travels are steps that only `tick` moves on. */
function page(overflows: Record<string, number>) {
  interface Wound extends MarqueeStep {
    left: number
    paused: boolean
    done?: () => void
    line?: string
  }
  let steps: Wound[] = []
  const log = { rests: 0, travelled: [] as string[], phase: null as 'rest' | 'go' | null, running: [] as readonly string[], arrived: new Set<string>() }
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
    measure: () => Object.entries(overflows).map(([line, overflow]) => ({ line, overflow, fontSize: 16 })),
    rest: (ms, done) => (log.rests++, add(ms, { done })),
    travel: (line, _overflow, ms) => (log.travelled.push(line), log.arrived.delete(line), add(ms, { line })),
    show: (phase, lines) => ((log.phase = phase), (log.running = lines)),
  })
  /** The ends of rests that have run out and not been heard yet, as an animation's `finish` is: an event that comes later. */
  let unheard: (() => void)[] = []
  const hear = () => {
    const ends = unheard
    unheard = []
    for (const end of ends) end()
  }
  /** Moves every step that is not paused on by `ms`, a millisecond at a time. `heard: false` leaves the last ends unheard. */
  const tick = (ms: number, heard = true) => {
    for (let t = 0; t < ms; t++) {
      for (const step of [...steps]) {
        if (step.paused || !steps.includes(step) || step.left <= 0) continue
        step.left -= 1
        if (step.left > 0) continue
        if (step.line) log.arrived.add(step.line)
        else if (step.done) unheard.push(step.done)
      }
      if (heard || t < ms - 1) hear()
    }
  }
  return { sequence, log, tick, hear, moving: () => steps.some((step) => step.line && !step.paused && step.left > 0) }
}

describe('the passes of a group', () => {
  const onePass = () => passPlan([{ overflow: 96, fontSize: 16 }])?.reset ?? 0

  it('never gives a distance to a name that fits', () => {
    const { sequence, log, tick } = page({ short: 0, long: 96 })
    sequence.set('on')
    tick(onePass() * 3)
    expect(log.travelled).toEqual(['long', 'long'])
  })

  it('starts nothing at all when every name fits', () => {
    const { sequence, log } = page({ short: 0, other: 0 })
    sequence.set('on')
    expect(log.rests).toBe(0)
    expect(log.phase).toBeNull()
  })

  it('does not start a third pass: the names rest with their ellipsis', () => {
    const { sequence, log, tick } = page({ long: 96 })
    sequence.set('on')
    tick(onePass() * MARQUEE.passes + 60_000)
    expect(log.travelled).toHaveLength(MARQUEE.passes)
    expect(log.phase).toBeNull()
    expect(log.running).toEqual([])
  })

  it('goes again when a cut name comes into view, and on a new visit', () => {
    const { sequence, log, tick } = page({ long: 96 })
    sequence.set('on')
    tick(onePass() * MARQUEE.passes)
    sequence.entered()
    tick(onePass() * MARQUEE.passes)
    sequence.set('off')
    sequence.set('on')
    tick(onePass() * MARQUEE.passes)
    expect(log.travelled).toHaveLength(MARQUEE.passes * 3)
  })

  it('does not advance while the story is stopped, and goes on from where it was', () => {
    const { sequence, log, tick, moving } = page({ long: 96 })
    sequence.set('on')
    tick(MARQUEE.restStart + 500)
    expect(moving()).toBe(true)
    sequence.set('paused')
    tick(60_000)
    expect(moving()).toBe(false)
    expect(log.arrived.has('long')).toBe(false)
    expect(log.phase).toBe('go')
    sequence.set('on')
    tick(1500)
    expect(log.arrived.has('long')).toBe(true)
  })

  it('starts nothing while the story is stopped, even when it stopped as a rest was ending', () => {
    const { sequence, log, tick, hear, moving } = page({ long: 96 })
    sequence.set('on')
    // The rest has run out; the share sheet opens before its end is heard. The travel that follows must not leave.
    tick(MARQUEE.restStart, false)
    sequence.set('paused')
    hear()
    tick(60_000)
    expect(moving()).toBe(false)
    expect(log.arrived.has('long')).toBe(false)
    sequence.set('on')
    tick(2500)
    expect(log.arrived.has('long')).toBe(true)
  })

  it('stays at rest after a hold once its passes are done', () => {
    const { sequence, log, tick } = page({ long: 96 })
    sequence.set('on')
    tick(onePass() * MARQUEE.passes)
    sequence.set('paused')
    sequence.set('on')
    tick(onePass())
    expect(log.travelled).toHaveLength(MARQUEE.passes)
  })

  it('puts every name back when the story is left', () => {
    const { sequence, log, tick, moving } = page({ long: 96 })
    sequence.set('on')
    tick(MARQUEE.restStart + 500)
    sequence.set('off')
    expect(log.phase).toBeNull()
    expect(moving()).toBe(false)
    tick(60_000)
    expect(log.travelled).toHaveLength(1)
  })
})
