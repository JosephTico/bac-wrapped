import type { WrappedData } from '../../insights/types'
import type { Poster, PosterOptions } from '../../share/poster'
import { posterAmount } from '../kit'
import { AMOUNT_INSIDE, comparison, END, rows, SPEND_HEADING, SPEND_LABELS, tag, words, type SpendBar } from './copy'

const OFF = -99999

/**
 * Amounts are private on this story: unless the person turns the amounts
 * switch on, the poster leaves out the tag, every row that is an amount and
 * the amounts on the bars. The bars and the sentence carry the comparison.
 */
export function poster(poster: Poster, data: WrappedData, options: PosterOptions): void {
  const { salary } = data
  if (!salary) return
  const discreet = options.hideAmounts
  const end = poster.cqi(END)
  const body = poster.size('body')
  poster.background()
  poster.livery('rail')

  const board = { x: poster.gutter, y: poster.cqb(14), width: poster.cqi(32), height: poster.cqb(16) }
  const { ink } = poster.placard(board)
  poster.counter(salary.paydays, { ...board, x: board.x + poster.cqi(2), width: board.width - poster.cqi(4) }, ink)
  const block = { x: poster.cqi(42), width: end - poster.cqi(42) }
  const lines = words(salary)
  const height = poster.fitted(lines, { ...block, x: OFF, y: 0 }).bottom
  poster.fitted(lines, { ...block, y: board.y + (board.height - height) / 2 })
  if (!discreet) poster.tag(tag(salary), { y: poster.cqb(32), maxWidth: end - poster.gutter })

  // The rows that may be shown close up: none leaves a gap.
  let y = poster.cqb(38)
  for (const row of rows(salary)) {
    if (discreet && row.amount) continue
    const middle = y + poster.cqb(2.25)
    const measured = poster.sticker(row.sticker, { x: OFF, y: OFF })
    const sticker = poster.sticker(row.sticker, { x: poster.gutter, y: middle - measured.height / 2 })
    const x = sticker.x + sticker.width + poster.cqi(2.4)
    poster.text(row.phrase, { x, y: middle - (body * 1.12) / 2, size: 'body', weight: 700, maxLines: 1, minSize: body * 0.75, maxWidth: end - x })
    y += poster.cqb(5)
  }

  const payday = comparison(salary)
  if (payday?.bars) {
    poster.text(SPEND_HEADING, { y: poster.cqb(60.5), size: 'body', weight: 700, maxLines: 1, minSize: body * 0.8, maxWidth: end - poster.gutter })
    // A label over each bar; the bars start together, so their lengths compare.
    const bar = (top: number, spend: SpendBar, tone: 'cream' | 'cobalt', label: string) => {
      poster.text(label, { y: poster.cqb(top), size: 'note', weight: 700, maxLines: 1, maxWidth: end - poster.gutter })
      const box = { x: poster.gutter, y: poster.cqb(top + 2.2), width: poster.cqi(spend.length), height: poster.cqb(3.5) }
      const { ink: colour } = poster.placard(box, tone)
      if (discreet) return
      const middle = box.y + box.height / 2
      if (spend.length >= AMOUNT_INSIDE) {
        posterAmount(poster, spend.amount, { end: box.x + box.width - poster.cqi(2), middle, size: 'body', color: colour })
      } else {
        const width = posterAmount(poster, spend.amount, { end: OFF, middle: OFF, size: 'body', color: '--color-fg' })
        posterAmount(poster, spend.amount, { end: box.x + box.width + poster.cqi(1.6) + width, middle, size: 'body', color: '--color-fg' })
      }
    }
    bar(64, payday.bars.rest, 'cream', SPEND_LABELS.rest)
    bar(71, payday.bars.payday, 'cobalt', SPEND_LABELS.payday)
  }
  if (payday) poster.text(payday.sentence, { y: poster.cqb(payday.bars ? 78.5 : 62), size: 'body', maxWidth: end - poster.gutter })
  poster.footer()
}
