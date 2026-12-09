import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
// The pure module, not the kit's index: that one brings GSAP into the first paint.
import { fitBlock, type FittedLine, type MeasuredLine } from '../stories/kit/fit'

/** Stretches the ruler is measured at; `fitBlock` interpolates between them. */
const STOPS = [50, 75, 100, 125, 150]

interface FittedProps {
  as: 'h1' | 'h2' | 'p' | 'span'
  /** One entry per fitted line. */
  lines: readonly string[]
  className?: string
  style?: CSSProperties
  /** What assistive technology reads in place of the lines, when the lines are a picture of it. */
  label?: string
  /** Marks a piece of a line (pieces are split at spaces, breaking or not) for styling: crossed out, or newly arrived. */
  mark?: (word: string) => 'struck' | 'new' | undefined
  /** A legibility floor: the narrowest `font-stretch` a line is set at, in percent. */
  minStretch?: number
  /** Lets a line too short for the block at the widest stretch grow to span it, up to this many times its size. */
  fill?: number
  /** Drawn over the block: inside the element, after its lines. */
  children?: ReactNode
}

/**
 * How much larger than laid out an element is drawn, when an ancestor scales it evenly (the upload page's opening
 * sets its wordmark large by a transform). 1 otherwise: a turned or unevenly scaled block is read as it always was.
 */
function drawnScale(element: HTMLElement): number {
  const { width, height } = element.getBoundingClientRect()
  const laid = getComputedStyle(element)
  const across = width / parseFloat(laid.width)
  const down = height / parseFloat(laid.height)
  if (!Number.isFinite(across) || !Number.isFinite(down) || across <= 0) return 1
  return Math.abs(across - 1) > 0.001 && Math.abs(across / down - 1) < 0.005 ? across : 1
}

/**
 * A fitted block outside a story: stacked display lines that all span the
 * block, each at its own `font-stretch`. The fitting is the story kit's
 * (`fitBlock`); this is its phrasing-content shell, so it can be a heading,
 * sized by the font size of the element it is.
 */
export function Fitted({ as: Tag, lines, className, style, label, mark, minStretch, fill, children }: FittedProps) {
  const key = lines.join('\n')
  const block = useRef<HTMLSpanElement>(null)
  const ruler = useRef<HTMLSpanElement>(null)
  const [fitted, setFitted] = useState<{ key: string; lines: FittedLine[] } | null>(null)

  useLayoutEffect(() => {
    const element = block.current
    const rows = ruler.current
    if (!element || !rows) return
    let last = ''
    const fit = () => {
      const target = element.clientWidth
      if (target === 0) return
      // With a floor, a line that would be set narrower wraps instead, and a single word too long for it is set smaller.
      const stops = minStretch === undefined ? STOPS : [minStretch, ...STOPS.filter((stop) => stop > minStretch)]
      const measured = measure(rows, stops, drawnScale(element))
      const next = fitBlock(measured, target, stops)
      if (fill) {
        // A line still short of the block at the widest stretch is set larger until it spans it.
        for (const line of next) {
          if (line.fit !== 'short') continue
          const width = widthAtWidest(measured[line.source], line.text)
          if (width > 0) line.scale = Math.min(target / width, fill)
        }
      }
      const signature = JSON.stringify(next)
      if (signature === last) return
      last = signature
      setFitted({ key, lines: next })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    // The first fit may have measured the fallback font: fit again once the display face is in.
    // When the font cannot be fetched the promise rejects, and the fit to the fallback stands.
    let mounted = true
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(element)
    document.fonts.load(`${fontWeight} ${fontSize} ${fontFamily}`, key).then(
      () => mounted && fit(),
      () => {},
    )
    return () => {
      mounted = false
      observer.disconnect()
    }
  }, [key, minStretch, fill])

  const shown: FittedLine[] =
    fitted?.key === key ? fitted.lines : lines.map((text, source) => ({ text, stretch: 100, fit: 'fitted', scale: 1, source }))

  return (
    <Tag className={className} style={style}>
      {label && <span className="visually-hidden">{label}</span>}
      <span ref={block} className="fitted" aria-hidden={label ? true : undefined}>
        <span ref={ruler} className="fitted-ruler" aria-hidden="true">
          {lines.map((line, index) => (
            <span key={index}>
              <span>{line}</span>
              <span>{' '}</span>
              {line.split(' ').map((word, w) => (
                <span key={w}>{word}</span>
              ))}
            </span>
          ))}
        </span>
        {shown.map((line, index) => (
          <Fragment key={index}>
            {index > 0 && ' '}
            <span
              className="fitted-line"
              data-fit={line.fit}
              style={{ '--fit': `${line.stretch}%`, '--fit-scale': line.scale } as CSSProperties}
            >
              {mark
                ? // Pieces and what separates them: a no-break space glues two pieces into one word for the fitter, not for the eye.
                  line.text.split(/([ \u00a0])/).map((piece, p) =>
                    p % 2 === 1 ? (
                      piece
                    ) : (
                      // Keyed by the piece, so one that stays in place does not land again.
                      <span key={`${p} ${piece}`} className="fitted-word" data-word={mark(piece)}>
                        {piece}
                      </span>
                    ),
                  )
                : line.text}
            </span>
          </Fragment>
        ))}
      </span>
      {children}
    </Tag>
  )
}

/**
 * Reads every ruler row (the line, a space, each word) at every stop: one write and one batch of reads per stop.
 * `zoom` is how much larger than laid out the block is drawn; the readings are taken back by it.
 */
function measure(ruler: HTMLElement, stops: readonly number[], zoom: number): MeasuredLine[] {
  const rows = Array.from(ruler.children) as HTMLElement[]
  const lines = rows.map((row) => ({
    text: row.firstElementChild?.textContent ?? '',
    widths: [] as number[],
    space: [] as number[],
    words: Array.from(row.children)
      .slice(2)
      .map((word) => ({ text: word.textContent ?? '', widths: [] as number[] })),
  }))
  for (const stop of stops) {
    ruler.style.fontStretch = `${stop}%`
    rows.forEach((row, index) => {
      const [full, space, ...words] = Array.from(row.children, (cell) => cell.getBoundingClientRect().width / zoom)
      lines[index].widths.push(full)
      lines[index].space.push(space)
      words.forEach((width, w) => lines[index].words[w].widths.push(width))
    })
  }
  ruler.style.removeProperty('font-stretch')
  return lines
}

/** The width of a fitted line (some of a source line's words) at the last stop measured, the widest stretch. */
function widthAtWidest(source: MeasuredLine, text: string): number {
  const words = text.split(' ')
  const pool = [...source.words]
  let width = (words.length - 1) * (source.space.at(-1) ?? 0)
  for (const word of words) {
    const index = pool.findIndex((candidate) => candidate.text === word)
    if (index === -1) return 0
    width += pool.splice(index, 1)[0].widths.at(-1) ?? 0
  }
  return width
}
