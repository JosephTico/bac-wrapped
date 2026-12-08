import { formatColones, formatPercent } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster, PosterOptions } from '../../share/poster'
import { closing, closingShare, CUT_BOARDS, CUT_COLUMN, cuts, ESTIMATE, line, net, SLIP, SLIP_AFTER, UNSEEN_WORDS, unseen } from './copy'

const OFF = -99999

/**
 * Amounts are private on this story: unless the person turns `Mostrar
 * montos` on, the poster shows shares of the salary and no colón figure.
 */
export function poster(poster: Poster, data: WrappedData, options: PosterOptions): void {
  const { deductions } = data
  if (!deductions) return
  const shares = options.hideAmounts
  const list = cuts(deductions)
  const pad = poster.cqi(4)
  const note = poster.size('note')
  poster.background()
  poster.livery('chevron')

  // What is left of the slip after both cuts.
  const taken = poster.cqb(SLIP.h) * Math.min(0.6, list[0].share + list[1].share)
  const slip = { x: poster.cqi(SLIP.x), y: poster.cqb(SLIP.y) + taken, width: poster.cqi(SLIP.to - SLIP.x), height: poster.cqb(SLIP.h) - taken }
  const { ink } = poster.placard(slip)
  const inner = { x: slip.x + pad, width: slip.width - 2 * pad, color: ink }
  const arrived = shares ? [] : [{ text: formatColones(net(deductions)), max: 75 }]
  const wordsHeight = poster.fitted(SLIP_AFTER, { ...inner, x: OFF, y: 0, size: 'title' }).bottom
  const amountHeight = arrived.length > 0 ? poster.fitted(arrived, { ...inner, x: OFF, y: 0, size: 'lead', weight: 800 }).bottom + poster.cqb(1.6) : 0
  const top = slip.y + (slip.height - wordsHeight - amountHeight) / 2
  poster.fitted(SLIP_AFTER, { ...inner, y: top, size: 'title' })
  if (arrived.length > 0) poster.fitted(arrived, { ...inner, y: top + wordsHeight + poster.cqb(1.6), size: 'lead', weight: 800 })

  list.forEach((cut, index) => {
    const box = { x: poster.cqi(CUT_COLUMN.x), y: poster.cqb(CUT_BOARDS[index].y), width: poster.cqi(CUT_COLUMN.to - CUT_COLUMN.x), height: poster.cqb(CUT_BOARDS[index].h) }
    const { ink: colour } = poster.placard(box, 'accent')
    const column = { x: box.x + poster.cqi(3), width: box.width - poster.cqi(6), color: colour }
    const amount = shares ? [] : [{ text: formatColones(cut.amount), max: 75 }]
    const gap = poster.cqb(1.2)
    const word = poster.fitted([cut.word], { ...column, x: OFF, y: 0 }).bottom
    const figure = amount.length > 0 ? poster.fitted(amount, { ...column, x: OFF, y: 0, size: 'lead', weight: 800 }).bottom + gap : 0
    const noteLines = poster.text(cut.note, { x: OFF, y: OFF, size: 'note', font: 'mono', weight: 500, maxWidth: column.width }).lines.length
    let y = box.y + (box.height - word - figure - gap - noteLines * note * 1.2) / 2
    poster.fitted([cut.word], { ...column, y })
    y += word + gap
    if (amount.length > 0) {
      poster.fitted(amount, { ...column, y, size: 'lead', weight: 800 })
      y += figure
    }
    poster.text(cut.note, { x: column.x, y, size: 'note', font: 'mono', weight: 500, lineHeight: 1.2, maxWidth: column.width, color: colour })
  })

  // The figure slot: the amount nobody saw, or its share of the salary.
  const figure = [shares ? formatPercent(deductions.share) : formatColones(unseen(deductions))]
  const figureHeight = poster.fitted(figure, { x: OFF, y: 0, size: 'figure' }).bottom
  poster.fitted(figure, { y: poster.cqb(63) - figureHeight, size: 'figure' })
  poster.fitted([UNSEEN_WORDS], { y: poster.cqb(63.5) })
  poster.text(ESTIMATE, { y: poster.cqb(69.5), size: 'note', font: 'mono', weight: 500, lineHeight: 1.2 })
  poster.text(line(deductions), { y: poster.cqb(74.5), size: 'body', weight: 700 })

  const board = { x: poster.gutter, y: poster.cqb(80), width: poster.cqi(88), height: poster.cqb(6) }
  const { ink: closingInk } = poster.placard(board)
  const text = shares ? closingShare(deductions) : closing(deductions)
  const style = { size: 'note', weight: 700, lineHeight: 1.2, maxWidth: board.width - 2 * pad, maxLines: 2, minSize: note * 0.8 } as const
  const lines = poster.text(text, { ...style, x: OFF, y: OFF })
  poster.text(text, { ...style, x: board.x + pad, y: board.y + (board.height - lines.lines.length * lines.size * 1.2) / 2, color: closingInk })
  poster.footer()
}
