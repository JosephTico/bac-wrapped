import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
// The pure module, not the kit's index: that one brings GSAP into the first paint.
import { fitBlock, type FittedLine, type MeasuredLine } from '../stories/kit/fit'

/** Stretches the ruler is measured at; `fitBlock` interpolates between them. */
const STOPS = [50, 75, 100, 125, 150]

interface FittedProps {
  as: 'h1' | 'h2' | 'p'
  /** One entry per fitted line. */
  lines: readonly string[]
  className?: string
}

/**
 * A fitted block outside a story: stacked display lines that all span the
 * block, each at its own `font-stretch`. The fitting is the story kit's
 * (`fitBlock`); this is its phrasing-content shell, so it can be a heading,
 * sized by the font size of the element it is.
 */
export function Fitted({ as: Tag, lines, className }: FittedProps) {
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
      const next = fitBlock(measure(rows), target, STOPS)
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
  }, [key])

  const shown: FittedLine[] =
    fitted?.key === key ? fitted.lines : lines.map((text, source) => ({ text, stretch: 100, fit: 'fitted', scale: 1, source }))

  return (
    <Tag className={className}>
      <span ref={block} className="fitted">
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
              {line.text}
            </span>
          </Fragment>
        ))}
      </span>
    </Tag>
  )
}

/** Reads every ruler row (the line, a space, each word) at every stop: one write and one batch of reads per stop. */
function measure(ruler: HTMLElement): MeasuredLine[] {
  const rows = Array.from(ruler.children) as HTMLElement[]
  const lines = rows.map((row) => ({
    text: row.firstElementChild?.textContent ?? '',
    widths: [] as number[],
    space: [] as number[],
    words: Array.from(row.children)
      .slice(2)
      .map((word) => ({ text: word.textContent ?? '', widths: [] as number[] })),
  }))
  for (const stop of STOPS) {
    ruler.style.fontStretch = `${stop}%`
    rows.forEach((row, index) => {
      const [full, space, ...words] = Array.from(row.children, (cell) => cell.getBoundingClientRect().width)
      lines[index].widths.push(full)
      lines[index].space.push(space)
      words.forEach((width, w) => lines[index].words[w].widths.push(width))
    })
  }
  ruler.style.removeProperty('font-stretch')
  return lines
}
