import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { devQuery } from './dev'
import { nameFloor } from './fit'
import { FittedBlock, type StorySize } from './FittedBlock'
import { Marquee } from './Marquee'
import './name-block.css'

export interface NameBlockProps {
  /** A merchant, place or label of any length. */
  text: string
  /** Type sizes to try, largest first. The first whose lines fit the box is used; the last is the smallest the name is ever set at. */
  sizes: readonly StorySize[]
  className?: string
}

/**
 * A fitted block for text of unknown length inside a box of fixed height.
 * Two limits hold: at each size the name is never condensed below that
 * size's floor on the width axis (`nameFloor`: 62 for a hero size, 75 for a
 * small one), and it is never set smaller than the last of `sizes`. Inside
 * them it takes the largest size whose lines fit the box (a name of several
 * words wraps before it is squeezed). A name that does not fit even at the
 * smallest size and its floor is not squeezed: it is set there on one line
 * and runs as a `Marquee`.
 * The box fills its parent, so give the parent the height the name may take.
 */
export function NameBlock({ text, sizes, className }: NameBlockProps) {
  const box = useRef<HTMLDivElement>(null)
  const key = `${sizes.join()}|${text}`
  const [fit, setFit] = useState({ key, step: 0, run: false })
  const last = sizes.length - 1
  const step = fit.key === key ? Math.min(fit.step, last) : 0
  const run = fit.key === key && fit.run

  useLayoutEffect(() => {
    const element = box.current
    const block = element?.firstElementChild
    if (run || !element || !(block instanceof HTMLElement)) return
    const check = () => {
      if (element.clientHeight === 0) return
      // A word wider than the box at the floor, or lines too tall for the box, take the next size down;
      // at the smallest size the name runs on one line instead. One pixel of slack: cap-trimmed lines land on fractions of a pixel.
      const squeezed = block.querySelector('[data-fit="over"]') !== null
      if (!squeezed && block.offsetHeight <= element.clientHeight + 1) return
      setFit(step < last ? { key, step: step + 1, run: false } : { key, step, run: true })
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(block)
    observer.observe(element)
    return () => observer.disconnect()
  }, [key, step, last, run])

  // A wider box may hold the name again: the fit starts over when the box's width changes.
  useLayoutEffect(() => {
    const element = box.current
    if (!run || !element) return
    let width = element.clientWidth
    const observer = new ResizeObserver(() => {
      if (Math.abs(element.clientWidth - width) < 1) return
      width = element.clientWidth
      setFit({ key, step: 0, run: false })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [key, run])

  return (
    <div ref={box} className={className ? `name-block ${className}` : 'name-block'} data-size={run ? sizes[last] : undefined} style={run ? ({ '--fit': floorAt(sizes[last]) } as CSSProperties) : undefined}>
      {run ? <Marquee className="kit-fit-line name-block-run">{text}</Marquee> : <FittedBlock lines={[{ text, min: floorAt(sizes[step]) }]} size={sizes[step]} />}
    </div>
  )
}

/** `&floor=50` (DEV) shows names as they were before they had a floor. */
function floorAt(size: StorySize): number {
  return devQuery('floor') ?? nameFloor(size)
}
