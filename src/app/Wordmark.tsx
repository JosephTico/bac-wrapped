import type { CSSProperties, ReactNode } from 'react'
import { markRows, SITE_NAME, wordmarkFor } from './bank-mark'
import { Fitted } from './Fitted'

interface WordmarkProps {
  as: 'h1' | 'p'
  className: string
  /** The wordmark's labels for the banks of the statements loaded (`listMarks`), BAC first. */
  banks: readonly string[]
  /** Drawn over the mark, inside its element (the upload page's opening sets other names on its first line). */
  children?: ReactNode
}

/**
 * The narrowest a bank's name is set. Below this, at the mark's weight, the
 * letters of `PROMERICA` and `DAVIVIENDA` touch and their counters close: a
 * line that does not fit at this stretch is set smaller, never narrower.
 */
export const NAMES_FLOOR = 75

/** How much larger a line still short at the widest stretch (`+ DAVIBANK`, `+ BCR`) may be set, so that it spans the block like the others. */
export const SHORT_LINE_GROWTH = 1.5

/**
 * The product's name as a fitted block. With statements from other banks it
 * plays along: `BAC` is crossed out for the bank that was loaded, or keeps
 * company with it. The joke is for the eye; the name read out never changes.
 */
export function Wordmark({ as, className, banks, children }: WordmarkProps) {
  const { lines, struck } = wordmarkFor(banks)
  const rows = markRows(banks)
  const classes = [className, rows > 0 && 'wordmark-banked']
  return (
    <Fitted
      as={as}
      className={classes.filter(Boolean).join(' ')}
      style={rows > 0 ? ({ '--mark-rows': rows } as CSSProperties) : undefined}
      lines={lines}
      label={SITE_NAME}
      minStretch={rows > 0 ? NAMES_FLOOR : undefined}
      fill={rows > 0 ? SHORT_LINE_GROWTH : undefined}
      mark={(word) => (word === 'WRAPPED' ? undefined : word === 'BAC' ? (struck ? 'struck' : undefined) : 'new')}
    >
      {children}
    </Fitted>
  )
}
