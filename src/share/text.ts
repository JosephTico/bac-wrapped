/** Width of `text` at `size` px, in px. */
export type Measure = (text: string, size: number) => number

export interface FitOptions {
  maxWidth: number
  /** Starting size in px; the text shrinks from here until it fits. */
  size: number
  /** Smallest size allowed; at this size overflow is cut with an ellipsis. */
  minSize?: number
  maxLines?: number
}

export interface FittedText {
  lines: string[]
  size: number
}

/**
 * Wraps `text` on spaces into at most `maxLines` lines no wider than
 * `maxWidth`, shrinking the size one pixel at a time down to `minSize`.
 * Explicit `\n` always breaks.
 */
export function fitText(text: string, measure: Measure, options: FitOptions): FittedText {
  const { maxWidth, size, maxLines = Infinity } = options
  const minSize = Math.min(options.minSize ?? size, size)
  for (let current = size; current > minSize; current -= 1) {
    const lines = wrap(text, (t) => measure(t, current), maxWidth)
    if (lines.length <= maxLines && lines.every((line) => measure(line, current) <= maxWidth)) {
      return { lines, size: current }
    }
  }
  const width = (t: string) => measure(t, minSize)
  const lines = wrap(text, width, maxWidth)
  if (lines.length <= maxLines && lines.every((line) => width(line) <= maxWidth)) return { lines, size: minSize }
  const kept = lines.slice(0, maxLines).map((line) => truncate(line, width, maxWidth))
  const last = kept.length - 1
  if (lines.length > maxLines && !kept[last].endsWith('…')) kept[last] = truncate(`${kept[last]}…`, width, maxWidth)
  return { lines: kept, size: minSize }
}

function wrap(text: string, width: (text: string) => number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word
      if (line && width(candidate) > maxWidth) {
        lines.push(line)
        line = word
      } else {
        line = candidate
      }
    }
    lines.push(line)
  }
  return lines
}

function truncate(line: string, width: (text: string) => number, maxWidth: number): string {
  if (width(line) <= maxWidth) return line
  let cut = line.replace(/…$/, '')
  while (cut.length > 1 && width(`${cut}…`) > maxWidth) cut = cut.slice(0, -1).trimEnd()
  return `${cut}…`
}
