/**
 * The timing of a marquee pass. Every line of a group leaves together, runs
 * at the same reading speed, arrives at its own end, waits there, and the
 * whole group resets at once: one clock per group, not one per line.
 */
export const MARQUEE = {
  /** A line rests at its start this long before it leaves, ms. */
  restStart: 1400,
  /** The group waits this long after its longest line has arrived, ms. */
  restEnd: 1600,
  /** Reading speed, in the line's own em per second: about six characters. */
  speed: 3,
  /** Passes a group makes before it rests with its ellipsis again. */
  passes: 2,
} as const

/** A line overflows when its text is wider than its box by more than a pixel: less than that is rounding. */
export function overflowOf(scrollWidth: number, clientWidth: number): number {
  const over = scrollWidth - clientWidth
  return over > 1 ? over : 0
}

/** How long a line travels to bring its end into view, ms: its overflow at the reading speed. */
export function travelMs(overflow: number, fontSize: number): number {
  const perSecond = Math.max(1, fontSize * MARQUEE.speed)
  return (Math.max(0, overflow) / perSecond) * 1000
}

/** One pass of a group, ms from its start: when the lines leave, and when they all reset. Null when no line overflows. */
export function passPlan(lines: readonly { overflow: number; fontSize: number }[]): { leave: number; travel: number[]; reset: number } | null {
  const travel = lines.map((line) => travelMs(line.overflow, line.fontSize))
  const longest = Math.max(0, ...travel)
  if (longest === 0) return null
  return { leave: MARQUEE.restStart, travel, reset: MARQUEE.restStart + longest + MARQUEE.restEnd }
}

/** `on` runs the lines, `paused` holds every line where it is, `off` puts them back at rest with their ellipsis. */
export type MarqueeMode = 'on' | 'paused' | 'off'

/** Something a sequence started and can stop: a rest, or a line travelling. */
export interface MarqueeStep {
  pause(): void
  play(): void
  cancel(): void
}

/** What a sequence needs from the page. The kit's clock gives it animations; a test gives it a clock wound by hand. */
export interface MarqueeStage<Line> {
  /** The lines in view now with how far each overflows, read once per pass. */
  measure(): { line: Line; overflow: number; fontSize: number }[]
  /** A rest of `ms`. `done` is called once it has run its whole length, and never while it is paused. */
  rest(ms: number, done: () => void): MarqueeStep
  /** Moves a line by its overflow in `ms` and leaves it at its end. */
  travel(line: Line, overflow: number, ms: number): MarqueeStep
  /** Where the group is in its pass and which lines run in it; null and none when it is at rest. */
  show(phase: 'rest' | 'go' | null, lines: readonly Line[]): void
}

/**
 * The passes of one group. Only the lines that overflow are given a
 * distance; they leave together and reset together; after `MARQUEE.passes`
 * the group rests until `entered()` (a cut line came into view) or a new
 * visit (`off`, then `on`). Whatever it starts, it starts in the mode it is
 * in: nothing begins to move while the story is stopped.
 */
export function marqueeSequence<Line>(stage: MarqueeStage<Line>) {
  let mode: MarqueeMode = 'off'
  let passes = 0
  let timer: MarqueeStep | null = null
  let runs: MarqueeStep[] = []

  const stop = () => {
    timer?.cancel()
    timer = null
    for (const run of runs) run.cancel()
    runs = []
    stage.show(null, [])
  }

  const wait = (ms: number, then: () => void) => {
    // The end of a rest that was stopped or replaced in the meantime is not acted on.
    const step = stage.rest(ms, () => {
      if (timer === step) then()
    })
    timer = step
    if (mode === 'paused') step.pause()
  }

  const pass = () => {
    const found = stage.measure().filter((entry) => entry.overflow > 0)
    const plan = passPlan(found)
    for (const run of runs) run.cancel()
    runs = []
    if (!plan) return stop()
    const lines = found.map((entry) => entry.line)
    stage.show('rest', lines)
    wait(plan.leave, () => {
      stage.show('go', lines)
      runs = found.map(({ line, overflow }, index) => {
        const run = stage.travel(line, overflow, plan.travel[index])
        if (mode === 'paused') run.pause()
        return run
      })
      wait(plan.reset - plan.leave, () => {
        passes += 1
        // They all reset together; after the last pass they rest with their ellipsis.
        if (passes >= MARQUEE.passes) stop()
        else pass()
      })
    })
  }

  const begin = () => {
    passes = 0
    pass()
  }

  return {
    /** A cut line came into view: a group at rest goes again. */
    entered() {
      if (mode === 'on' && timer === null) begin()
    },
    set(next: MarqueeMode) {
      if (next === mode) return
      const from = mode
      mode = next
      if (next === 'off') return stop()
      if (next === 'paused') {
        timer?.pause()
        for (const run of runs) run.pause()
        return
      }
      // A group that had finished its passes stays at rest after a hold: only a new visit, or a line coming into view, starts it again.
      if (timer === null) {
        if (from === 'off') begin()
        return
      }
      timer.play()
      for (const run of runs) run.play()
    },
  }
}
