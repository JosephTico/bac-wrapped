import gsap from 'gsap'
import { CustomEase } from 'gsap/CustomEase'

gsap.registerPlugin(CustomEase)

/** Motion tokens from `tokens.css`, as GSAP eases and seconds. */
export interface MotionTokens {
  ease: Record<'roll' | 'detent' | 'snap' | 'count' | 'bounce' | 'smoothOut' | 'inOut', gsap.EaseFunction>
  /** Seconds. */
  duration: Record<'beat' | 'reveal' | 'roll' | 'flip' | 'count' | 'stripe' | 'quick' | 'fast', number>
  /** Seconds. */
  stagger: Record<'row' | 'line', number>
}

let cached: MotionTokens | undefined

/**
 * Reads the motion tokens once from the document, so timelines use the same
 * curves and durations as the CSS without repeating a value.
 */
export function motion(): MotionTokens {
  if (cached) return cached
  const style = getComputedStyle(document.documentElement)
  const seconds = (token: string) => {
    const value = style.getPropertyValue(token).trim()
    return parseFloat(value) / (value.endsWith('ms') ? 1000 : 1)
  }
  const ease = (token: string) => {
    const bezier = /cubic-bezier\(([^)]+)\)/.exec(style.getPropertyValue(token))
    return bezier ? CustomEase.create(token, bezier[1]) : gsap.parseEase('power3.out')
  }
  cached = {
    ease: {
      roll: ease('--ease-roll'),
      detent: ease('--ease-detent'),
      snap: ease('--ease-snap'),
      count: ease('--ease-count'),
      bounce: ease('--ease-bounce'),
      smoothOut: ease('--ease-smooth-out'),
      inOut: ease('--ease-in-out'),
    },
    duration: {
      beat: seconds('--duration-beat'),
      reveal: seconds('--duration-reveal'),
      roll: seconds('--duration-roll'),
      flip: seconds('--duration-flip'),
      count: seconds('--duration-count'),
      stripe: seconds('--duration-stripe'),
      quick: seconds('--duration-quick'),
      fast: seconds('--duration-fast'),
    },
    stagger: { row: seconds('--stagger-row'), line: seconds('--stagger-line') },
  }
  return cached
}
