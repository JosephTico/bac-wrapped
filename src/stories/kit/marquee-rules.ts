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
   * read as one word (about five characters), and never less than
   * `fade + margin`: see `margin`.
   */
  gap: 2.5,
  /** How far a soft edge reaches into the line, em. */
  fade: 1.4,
  /**
   * The least empty ground, em, that passes under the leading edge between
   * the end of the text and its copy while nothing is in the fade there
   * (`gap - fade`). The leading fade is taken off inside that stretch, where
   * nobody can see it go, so none is left to disappear when the copy lands.
   */
  margin: 0.5,
  /** Reading speed at the cruise, in the line's own em per second: about six characters. */
  speed: 3,
  /** A line picks its speed up over this long, ms, and the leading fade comes in with it. */
  leadIn: 400,
  /** A line slows into its rest over this long, ms. */
  leadOut: 500,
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

/**
 * One line's way from rest to rest. It gathers speed evenly over `lead`,
 * cruises at the reading speed of its type size, and loses it evenly over
 * `settle`: under an even change of speed the ground covered is half what
 * the cruise would cover in the same time, which is what `px` is.
 */
export interface MarqueeCurve {
  /** The whole way, px, and how long it takes, ms. */
  distance: number
  duration: number
  /** Gathering speed: how long, and the ground covered meanwhile. */
  lead: { ms: number; px: number }
  /** Slowing into the rest: how long, and the ground covered meanwhile. */
  settle: { ms: number; px: number }
  /**
   * When, ms, nothing is under the leading fade: from the end of the text
   * passing the leading edge to the copy's first letter reaching the fade.
   * The leading fade leaves inside it.
   */
  clear: { from: number; to: number }
}

/** The way of a line that travels `distance` at type size `fontSize`. */
export function travelCurve(distance: number, fontSize: number): MarqueeCurve {
  const speed = Math.max(1, fontSize * MARQUEE.speed) / 1000
  // A way too short to reach the cruise (no real line is) gathers and loses speed for less long.
  const short = Math.min(1, distance / ((speed * (MARQUEE.leadIn + MARQUEE.leadOut)) / 2))
  const lead = { ms: MARQUEE.leadIn * short, px: (speed * MARQUEE.leadIn * short) / 2 }
  const settle = { ms: MARQUEE.leadOut * short, px: (speed * MARQUEE.leadOut * short) / 2 }
  const cruise = Math.max(0, distance - lead.px - settle.px) / speed
  const duration = lead.ms + cruise + settle.ms
  // Both ends of the clear stretch are reached at the cruise.
  const at = (px: number) => Math.min(lead.ms + cruise, Math.max(lead.ms, lead.ms + (px - lead.px) / speed))
  const text = distance - MARQUEE.gap * fontSize
  return { distance, duration, lead, settle, clear: { from: at(text), to: at(text + (MARQUEE.gap - MARQUEE.fade) * fontSize) } }
}

/**
 * One pass of a group, ms from its start: when the lines leave, and when the
 * last has landed, which is when the next pass starts with its rest. Null
 * when no line runs.
 */
export function passPlan(curves: readonly { duration: number }[]): { leave: number; landed: number } | null {
  if (curves.length === 0) return null
  return { leave: MARQUEE.rest, landed: MARQUEE.rest + Math.max(...curves.map((curve) => curve.duration)) }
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
  /** Moves a line and its copy along `curve`, with its leading fade; at the end the line is as it was at rest. */
  travel(line: Line, curve: MarqueeCurve): MarqueeStep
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
    const curves = found.map((entry) => travelCurve(entry.distance, entry.fontSize))
    const plan = passPlan(curves)
    if (!plan) return stop()
    const lines = found.map((entry) => entry.line)
    stage.show('rest', lines)
    wait(plan.leave, () => {
      stage.show('go', lines)
      runs = lines.map((line, index) => {
        const run = stage.travel(line, curves[index])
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
