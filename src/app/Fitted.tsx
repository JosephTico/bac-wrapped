import { Fragment, useLayoutEffect, useRef } from 'react'

/** The width axis of Anybody. */
const NARROWEST = 50
const NORMAL = 100
const WIDEST = 150

/** `font-stretch` at which text measuring `narrow`, `normal` and `wide` px at 50, 100 and 150 spans `width`. */
function stretchFor(width: number, narrow: number, normal: number, wide: number): number {
  if (width <= narrow) return NARROWEST
  if (width >= wide) return WIDEST
  return width < normal
    ? NARROWEST + ((NORMAL - NARROWEST) * (width - narrow)) / (normal - narrow)
    : NORMAL + ((WIDEST - NORMAL) * (width - normal)) / (wide - normal)
}

/**
 * Gives every line the `font-stretch` that makes it span the block. A line
 * too short to reach the edge at 150 stays there, flush with the start; one
 * too long at 50 is allowed to wrap.
 */
function fit(block: HTMLElement): void {
  const lines = [...block.querySelectorAll<HTMLElement>(':scope > .fitted-line')]
  const stage = document.createElement('span')
  stage.className = 'fitted-probes'
  const probes = lines.map((line) =>
    [NARROWEST, NORMAL, WIDEST].map((stretch) => {
      const probe = document.createElement('span')
      probe.className = line.className
      // Inline, so no rule that animates the line's width can reach the probe.
      probe.style.animation = 'none'
      probe.style.fontStretch = `${stretch}%`
      probe.textContent = line.textContent
      stage.append(probe)
      return probe
    }),
  )
  block.append(stage)

  // All reads, then all writes, twice: the second pass corrects where the axis is not linear.
  const width = block.clientWidth
  const sizes = probes.map((set) => set.map((probe) => probe.getBoundingClientRect().width))
  const first = sizes.map(([narrow, normal, wide]) => stretchFor(width, narrow, normal, wide))
  probes.forEach((set, index) => (set[0].style.fontStretch = `${first[index]}%`))
  const landed = probes.map((set) => set[0].getBoundingClientRect().width)
  stage.remove()

  lines.forEach((line, index) => {
    const [narrow, , wide] = sizes[index]
    let stretch = first[index]
    if (landed[index] > width && stretch > NARROWEST) {
      stretch = NARROWEST + ((stretch - NARROWEST) * (width - narrow)) / (landed[index] - narrow)
    } else if (landed[index] < width - 1 && stretch < WIDEST) {
      stretch += ((WIDEST - stretch) * (width - landed[index])) / (wide - landed[index])
    }
    line.style.setProperty('--fit', `${Math.floor(stretch * 100) / 100}%`)
    line.toggleAttribute('data-wraps', narrow > width + 0.5)
  })
}

interface FittedProps {
  as: 'h1' | 'h2' | 'p'
  /** One entry per fitted line. */
  lines: readonly string[]
  className?: string
}

/** A fitted block: stacked display lines that all span the same inline size. */
export function Fitted({ as: Tag, lines, className }: FittedProps) {
  const block = useRef<HTMLSpanElement>(null)
  const text = lines.join('\n')

  useLayoutEffect(() => {
    const element = block.current
    if (!element) return
    let width = element.clientWidth
    fit(element)
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return
      width = element.clientWidth
      fit(element)
    })
    observer.observe(element)
    // The first fit may have measured the fallback font: fit again once the display face is in.
    let mounted = true
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(element)
    void document.fonts.load(`${fontWeight} ${fontSize} ${fontFamily}`, text).then(() => mounted && fit(element))
    return () => {
      mounted = false
      observer.disconnect()
    }
  }, [text])

  return (
    <Tag className={className}>
      <span ref={block} className="fitted">
        {lines.map((line, index) => (
          <Fragment key={index}>
            {index > 0 && ' '}
            <span className="fitted-line">{line}</span>
          </Fragment>
        ))}
      </span>
    </Tag>
  )
}
