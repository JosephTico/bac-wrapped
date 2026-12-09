import type { CSSProperties, ReactNode } from 'react'
import type { Tone } from './parts'

export interface FlipProps {
  /** The back is showing. */
  turned: boolean
  /** A tap, Enter or Space: turn it over, or back. */
  onTurn(): void
  /** The button's name: what it is and what its back shows. */
  label: string
  /** The axis it turns on: `y` like a card (default), `x` like a row of a split-flap board. */
  axis?: 'x' | 'y'
  front: ReactNode
  back: ReactNode
  /** Sets the `--placard-*` colours both faces read. */
  tone?: Tone
  /** What rides on the button without turning with it: a `<TouchLabel>`. */
  children?: ReactNode
  className?: string
  style?: CSSProperties
}

/**
 * An element that turns to show its back, and turns back. The button does
 * not rotate and owns the whole hit area; both faces live inside it, so it
 * is the same button before and after the turn and a tap on it never falls
 * through to the player. `aria-pressed` says which side is up.
 *
 * Size and place it with `className`; style the faces through
 * `.kit-flip-front` and `.kit-flip-back`. It takes taps from the start: keep
 * it out of reach until it has arrived with `at.arm('.my-flip', time)`.
 *
 * ```tsx
 * <Flip className="tms-row" axis="x" turned={open === index} onTurn={() => toggle(index)} label={name} front={…} back={…} />
 * ```
 */
export function Flip({ turned, onTurn, label, axis = 'y', front, back, tone, children, className, style }: FlipProps) {
  return (
    <button type="button" className={className ? `kit-flip ${className}` : 'kit-flip'} data-axis={axis} data-tone={tone} style={style} aria-label={label} aria-pressed={turned} onClick={onTurn}>
      <span className="kit-flip-turn" aria-hidden="true">
        <span className="kit-flip-face kit-flip-front">{front}</span>
        <span className="kit-flip-face kit-flip-back">{back}</span>
      </span>
      {children}
    </button>
  )
}
