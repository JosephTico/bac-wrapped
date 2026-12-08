import { useLayoutEffect, useRef, useState } from 'react'
import { FittedBlock, type StorySize } from './FittedBlock'
import './name-block.css'

export interface NameBlockProps {
  /** A merchant, place or label of any length. */
  text: string
  /** Type sizes to try, largest first. The first whose lines fit the box is used. */
  sizes: readonly StorySize[]
  className?: string
}

/**
 * A fitted block for text of unknown length inside a box of fixed height: it
 * steps down the type scale until its lines fit, and clips as a last resort.
 * The box fills its parent, so give the parent the height the name may take.
 */
export function NameBlock({ text, sizes, className }: NameBlockProps) {
  const box = useRef<HTMLDivElement>(null)
  const key = `${sizes.join()}|${text}`
  const [fit, setFit] = useState({ key, step: 0 })
  const last = sizes.length - 1
  const step = fit.key === key ? Math.min(fit.step, last) : 0

  useLayoutEffect(() => {
    const element = box.current
    const block = element?.firstElementChild
    if (!element || !(block instanceof HTMLElement)) return
    const check = () => {
      if (step >= last || element.clientHeight === 0) return
      // A word squeezed below the narrowest width, or lines too tall for the box, take the next size down.
      // One pixel of slack: cap-trimmed lines land on fractions of a pixel.
      const squeezed = block.querySelector('[data-fit="over"]') !== null
      if (squeezed || block.offsetHeight > element.clientHeight + 1) setFit({ key, step: step + 1 })
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(block)
    observer.observe(element)
    return () => observer.disconnect()
  }, [key, step, last])

  return (
    <div ref={box} className={className ? `name-block ${className}` : 'name-block'}>
      <FittedBlock lines={[text]} size={sizes[step]} />
    </div>
  )
}
