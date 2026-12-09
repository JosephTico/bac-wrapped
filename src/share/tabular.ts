export interface TabularRun {
  text: string
  /** Its start edge, from the start of the line. */
  x: number
  width: number
}

/**
 * A line laid out on tabular figures, as `font-variant-numeric: tabular-nums`
 * sets it in the stories: every digit takes `digit`, anything else what
 * `measure` gives it. A canvas cannot ask a font for its tabular figures, so
 * the poster places each run itself.
 */
export function tabularRuns(text: string, measure: (run: string) => number, digit: number): { runs: TabularRun[]; width: number } {
  let x = 0
  const runs = (text.match(/\d|\D+/g) ?? []).map((run) => {
    const placed = { text: run, x, width: /\d/.test(run) ? digit : measure(run) }
    x += placed.width
    return placed
  })
  return { runs, width: x }
}
