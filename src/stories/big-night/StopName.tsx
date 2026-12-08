import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

const WIDE = 75
const NARROW = 50

/**
 * A stop's name on one line: Anybody at 75% width, narrowed down to 50% when
 * it would not fit, and cut with an ellipsis past that.
 */
export function StopName({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(WIDE)

  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const fit = () => {
      const room = element.clientWidth
      if (room === 0) return
      const at = (stretch: number) => {
        element.style.fontStretch = `${stretch}%`
        return element.scrollWidth
      }
      const [wide, narrow] = [at(WIDE), at(NARROW)]
      element.style.removeProperty('font-stretch')
      // Advance widths run linearly along the width axis between the two.
      const next = wide <= room ? WIDE : narrow >= room ? NARROW : NARROW + ((room - narrow) / (wide - narrow)) * (WIDE - NARROW)
      setWidth((old) => (Math.abs(old - next) < 0.5 ? old : next))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    document.fonts.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', fit)
    }
  }, [text])

  return (
    <span ref={box} className="night-name" style={{ '--w': width } as CSSProperties}>
      {text}
    </span>
  )
}
