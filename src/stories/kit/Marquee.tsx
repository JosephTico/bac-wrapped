import type { ReactNode } from 'react'
import './marquee.css'

export interface MarqueeProps {
  /** One line of text: a name, a label, a title. */
  children: ReactNode
  /** The line's own class: its type, its colour, its place in a grid. */
  className?: string
}

/**
 * One line of text of any length, for a name, a label or a title that must
 * stay on one line. Text that fits is plain text and nothing runs. Text that
 * does not fit is cut with an ellipsis until its group's clock runs it: it
 * rests at its start, travels at a steady reading speed until its end is in
 * view, rests there, and resets to its start (it never scrolls back and never
 * loops as a ticker). The side where text remains fades softly.
 *
 * The clock belongs to the group the line is in: the story (`Story`), the
 * sheet of an `ExpandStory`, the panel of an `ExpandNode`. All overflowing
 * lines of a group that are in view leave together, arrive at their own end,
 * and reset together, so a list reads as one thing. A group runs only while
 * its story plays (not during the entrance, a hold, a pause, the share sheet
 * or a hidden tab), makes `MARQUEE.passes` passes and rests with its ellipses
 * again; it starts over on a new visit or when another cut line comes into
 * view. Under reduced motion nothing moves and the ellipsis stays.
 *
 * It is plain markup: the whole text is in the DOM once, so assistive tech
 * reads it once and it selects as any text does. Give it the box (a grid
 * track, a flex item with `min-inline-size: 0`) and the type through
 * `className`; it sets `overflow`, `white-space` and `text-overflow` itself.
 *
 * ```tsx
 * <Marquee className="kit-rank-name">{row.name}</Marquee>
 * ```
 */
export function Marquee({ children, className }: MarqueeProps) {
  return (
    <span className={className ? `kit-marquee ${className}` : 'kit-marquee'}>
      <span className="kit-marquee-text">{children}</span>
    </span>
  )
}
