import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { fitBlock, type FittedLine, type MeasuredLine } from './fit'

/** A step of the story type scale (`--story-text-*`). */
export type StorySize = 'note' | 'body' | 'lead' | 'title' | 'headline' | 'figure' | 'mega'

export interface FittedLineSpec {
  text: string
  /** Overrides the block's `size` for this line. */
  size?: StorySize
  /** Widest `font-stretch` the line may take, 50–150. Default 150. */
  max?: number
  /** Narrowest `font-stretch` the line may take: a name passes `NAME_FLOOR`. Default 50. */
  min?: number
}

export interface FittedBlockProps {
  /** One entry per line, top to bottom. */
  lines: readonly (string | FittedLineSpec)[]
  /** Type size of every line unless a line sets its own. Default `headline`. */
  size?: StorySize
  /**
   * The lines are a sentence: break it wherever it reads best and fit each
   * resulting line (the teaser). Default false: one fitted line per entry,
   * wrapped only when it cannot fit at 50%.
   */
  free?: boolean
  /** Where a line that cannot reach the edge sits. Default `start`. */
  align?: 'start' | 'center'
  className?: string
}

/** Stops the DOM is measured at; widths in between are interpolated. */
const STOPS = [50, 75, 100, 125, 150] as const

/**
 * The fitted block: stacked Anybody lines that all span the block's inline
 * size, each with its own `font-stretch` between 50% and 150%.
 *
 * - A line that cannot reach the edge at 150% stays at 150%, aligned to the start.
 * - A line that does not fit at 50% wraps into another fitted line.
 * - Re-fits when the block resizes and when fonts finish loading.
 *
 * The block fills its parent's inline size, so give the parent the width the
 * lines should span. Lines are `[data-fit-line]` for the timeline:
 * `at.land('.x [data-fit-line]', 2.6)`.
 */
export function FittedBlock({ lines, size = 'headline', free = false, align = 'start', className }: FittedBlockProps) {
  const specs = lines.map((line) => (typeof line === 'string' ? { text: line } : line))
  const key = JSON.stringify([specs, size, free])
  const root = useRef<HTMLDivElement>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const [fitted, setFitted] = useState<{ key: string; lines: FittedLine[] } | null>(null)

  useLayoutEffect(() => {
    const block = root.current
    const rows = ruler.current
    if (!block || !rows) return
    let last = ''
    const fit = () => {
      const target = block.clientWidth
      if (target === 0) return
      const next = fitBlock(measure(rows), target, STOPS)
      const signature = JSON.stringify(next)
      if (signature === last) return
      last = signature
      setFitted({ key, lines: next })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(block)
    document.fonts.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', fit)
    }
  }, [key])

  const shown: FittedLine[] =
    fitted?.key === key ? fitted.lines : specs.map((spec, source) => ({ text: spec.text, stretch: 100, fit: 'fitted', scale: 1, source }))
  // A block that wraps renders new line elements after the story built its timeline: ask for a rebuild.
  const count = shown.length
  useLayoutEffect(() => {
    root.current?.dispatchEvent(new CustomEvent('kit:relayout', { bubbles: true }))
  }, [count])

  return (
    <div ref={root} className={className ? `kit-fit ${className}` : 'kit-fit'} data-align={align} data-clear>
      <div ref={ruler} className="kit-fit-ruler" aria-hidden="true">
        {specs.map((spec, index) => (
          <div key={index} data-size={spec.size ?? size} data-free={free || undefined} data-max={spec.max} data-min={spec.min}>
            <span>{spec.text}</span>
            <span> </span>
            {spec.text.split(' ').map((word, w) => (
              <span key={w}>{word}</span>
            ))}
          </div>
        ))}
      </div>
      {shown.map((line, index) => (
        <span
          key={index}
          className="kit-fit-line"
          data-fit-line
          data-fit={line.fit}
          data-size={specs[line.source]?.size ?? size}
          style={{ '--fit': line.stretch, '--fit-scale': line.scale } as CSSProperties}
        >
          {line.text}
        </span>
      ))}
    </div>
  )
}

/** Reads every ruler row at every stop: one write and one batch of reads per stop. */
function measure(ruler: HTMLElement): MeasuredLine[] {
  const rows = Array.from(ruler.children) as HTMLElement[]
  const lines = rows.map((row): MeasuredLine & { widths: number[]; space: number[]; words: { text: string; widths: number[] }[] } => ({
    text: row.firstElementChild?.textContent ?? '',
    widths: [],
    space: [],
    words: Array.from(row.children)
      .slice(2)
      .map((word) => ({ text: word.textContent ?? '', widths: [] })),
    free: row.dataset.free !== undefined,
    max: row.dataset.max ? Number(row.dataset.max) : undefined,
    min: row.dataset.min ? Number(row.dataset.min) : undefined,
  }))
  for (const stop of STOPS) {
    ruler.style.fontStretch = `${stop}%`
    rows.forEach((row, index) => {
      // Computed widths, not client rects: an ancestor may be scaled mid-animation.
      const [full, space, ...words] = Array.from(row.children, (cell) => parseFloat(getComputedStyle(cell).width))
      lines[index].widths.push(full)
      lines[index].space.push(space)
      words.forEach((width, w) => lines[index].words[w].widths.push(width))
    })
  }
  ruler.style.removeProperty('font-stretch')
  return lines
}
