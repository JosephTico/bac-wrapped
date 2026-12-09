/**
 * The timing of a marquee: the looping ticker of a long song title. A line
 * rests at its start, then its text travels away while the same text follows
 * it in after a gap; when that copy reaches the start the line looks exactly
 * as it did at rest, and stops there. Every line of a group leaves together,
 * runs at the same reading speed and lands at its own time; the group rests
 * once the last has landed, and they leave together again: one clock per
 * group, not one per line.
 */
export const MARQUEE = {
  /**
   * A line rests at its start this long before it leaves, and again each time
   * it is back there, ms: time to read the part that shows (about 18
   * characters) and to see that it stopped on purpose.
   */
  rest: 3000,
  /**
   * The room between the end of the text and the copy that follows it, in the
   * line's own em: wide enough that the end of a name and its beginning never
   * read as one word (about five characters, and each edge fades 1.4em).
   */
  gap: 2.5,
  /** Reading speed, in the line's own em per second: about six characters. */
  speed: 3,
} as const

/** A line overflows when its text is wider than its box by more than a pixel: less than that is rounding. */
export function overflowOf(textWidth: number, boxWidth: number): number {
  const over = textWidth - boxWidth
  return over > 1 ? over : 0
}

/**
 * How far a line travels in one pass, px: its own width and the gap, which
 * brings the copy to where the text started. 0 for a line that fits: it gets
 * no copy and never moves.
 */
export function distanceOf(textWidth: number, boxWidth: number, fontSize: number): number {
  return overflowOf(textWidth, boxWidth) > 0 ? textWidth + MARQUEE.gap * fontSize : 0
}

/** How long a line travels `distance`, ms, at the reading speed of its type size. */
export function travelMs(distance: number, fontSize: number): number {
  const perSecond = Math.max(1, fontSize * MARQUEE.speed)
  return (Math.max(0, distance) / perSecond) * 1000
}

/**
 * One pass of a group, ms from its start: when the lines leave, how long each
 * travels, and when the last has landed, which is when the next pass starts
 * with its rest. Null when no line overflows.
 */
export function passPlan(lines: readonly { distance: number; fontSize: number }[]): { leave: number; travel: number[]; landed: number } | null {
  const travel = lines.map((line) => travelMs(line.distance, line.fontSize))
  const longest = Math.max(0, ...travel)
  if (longest === 0) return null
  return { leave: MARQUEE.rest, travel, landed: MARQUEE.rest + longest }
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
  /** The lines in view now with how far each travels (`distanceOf`: 0 when it fits), read once per pass. */
  measure(): { line: Line; distance: number; fontSize: number }[]
  /** A rest of `ms`. `done` is called once it has run its whole length, and never while it is paused. */
  rest(ms: number, done: () => void): MarqueeStep
  /** Moves a line and its copy by `distance` in `ms`; at the end the line is as it was at rest. */
  travel(line: Line, distance: number, ms: number): MarqueeStep
  /**
   * The lines that run, and whether they rest or have left: a line that runs
   * has its copy, one that no longer does loses it. Null and none when the
   * group is put back at rest with its ellipses.
   */
  show(phase: 'rest' | 'go' | null, lines: readonly Line[]): void
}

/**
 * The passes of one group, for as long as it is `on`. Only the lines that
 * overflow run; they rest `MARQUEE.rest` at their start, leave together, and
 * each lands at its own time; when the last has landed the next pass begins
 * with the same rest. A group with nothing to run waits for `entered()` (a
 * cut line came into view). Whatever it starts, it starts in the mode it is
 * in: nothing begins to move while the story is stopped.
 */
export function marqueeSequence<Line>(stage: MarqueeStage<Line>) {
  let mode: MarqueeMode = 'off'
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
    for (const run of runs) run.cancel()
    runs = []
    const found = stage.measure().filter((entry) => entry.distance > 0)
    const plan = passPlan(found)
    if (!plan) return stop()
    const lines = found.map((entry) => entry.line)
    stage.show('rest', lines)
    wait(plan.leave, () => {
      stage.show('go', lines)
      runs = found.map(({ line, distance }, index) => {
        const run = stage.travel(line, distance, plan.travel[index])
        if (mode === 'paused') run.pause()
        return run
      })
      // The last line has landed: the group rests, and they all leave together again.
      wait(plan.landed - plan.leave, pass)
    })
  }

  return {
    /** A cut line came into view: a group with nothing running starts. */
    entered() {
      if (mode === 'on' && timer === null) pass()
    },
    set(next: MarqueeMode) {
      if (next === mode) return
      mode = next
      if (next === 'off') return stop()
      if (next === 'paused') {
        timer?.pause()
        for (const run of runs) run.pause()
        return
      }
      // Nothing was running (a new visit, or a panel opened while the story was stopped): look for lines.
      if (timer === null) return pass()
      timer.play()
      for (const run of runs) run.play()
    },
  }
}
