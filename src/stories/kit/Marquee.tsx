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
 * does not fit is cut with an ellipsis until its group's clock runs it, as a
 * music player runs a long song title: it rests at its start (`MARQUEE.rest`),
 * then travels at a steady reading speed while the same text follows it in
 * after a gap (`MARQUEE.gap`); when that copy reaches the start the line
 * looks exactly as it did at rest, stops there, and after the rest goes
 * again. It never stops at its far end and never jumps back: it gathers
 * speed as it leaves and settles into its rest. The edge where text remains
 * fades softly: the end edge always; the start edge comes in as the text
 * leaves and is taken off while only the gap is under it, so none is left
 * to disappear when the copy lands.
 *
 * The clock belongs to the group the line is in: the story (`Story`), the
 * sheet of an `ExpandStory`, the panel of an `ExpandNode`. All overflowing
 * lines of a group that are in view leave together and land at their own
 * time; when the last has landed the group rests and they leave together
 * again, so a list never looks like tickers out of step. A group runs for as
 * long as its story plays (not during the entrance, a hold, a pause, the
 * share sheet or a hidden tab: the player's pause is its pause control).
 * Under reduced motion nothing moves and the ellipsis stays.
 *
 * It is plain markup: the whole text is in the DOM once, so assistive tech
 * reads it once and it selects as any text does. The copy is added by the
 * clock only to a line that runs, hidden from assistive tech, and drawn by
 * CSS, so find-in-page and copying still get the name once. Give the line
 * its box (a grid track, a flex item with `min-inline-size: 0`) and its type
 * through `className`; it sets `overflow`, `white-space` and `text-overflow`
 * itself.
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
