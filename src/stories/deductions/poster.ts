import { formatColones, formatPercent } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster, PosterOptions } from '../../share/poster'
import { posterLineShift } from '../kit'
import { closing, closingShare, cuts, ESTIMATE, line, net, setHalves, SLIP_AFTER, UNSEEN_WORDS, unseen } from './copy'
import { AREA, CLOSING_PAD, CUT_COLUMN, CUTS, SLIP, stackLayout } from './layout'

const OFF = -99999

/**
 * Amounts are private on this story: unless the person turns `Mostrar
 * montos` on, the poster shows shares of the salary and no colón figure.
 */
export function poster(poster: Poster, data: WrappedData, options: PosterOptions): void {
  const { deductions } = data
  if (!deductions) return
  const { ctx } = poster
  const shares = options.hideAmounts
  const list = cuts(deductions)
  const pad = poster.cqi(4)
  const note = poster.size('note')
  const body = poster.size('body')
  const frame = poster.cqi(AREA.to - AREA.x)
  poster.background()
  poster.livery('chevron')

  // The stack is measured first: the boards take what it leaves.
  const widthAt = (size: number) => (text: string) => {
    ctx.font = `700 ${size}px ${poster.family('body')}`
    return ctx.measureText(text).width
  }
  const figure = [shares ? formatPercent(deductions.share) : formatColones(unseen(deductions))]
  const estimate = { size: 'note', font: 'mono', weight: 500, lineHeight: 1.2, maxWidth: frame } as const
  // The sentence under the figure puts the share in colones (`₡16 de cada ₡100`): with amounts hidden the figure says it alone.
  const lineRows = shares ? [] : setHalves(line(deductions), widthAt(body), frame)
  const closingRows = setHalves(shares ? closingShare(deductions) : closing(deductions), widthAt(note), frame - 2 * pad)
  const heights = {
    figure: poster.fitted(figure, { x: OFF, y: 0, size: 'figure' }).bottom,
    words: poster.fitted([UNSEEN_WORDS], { x: OFF, y: 0 }).bottom,
    estimate: poster.text(ESTIMATE, { ...estimate, x: OFF, y: OFF }).lines.length * note * 1.2,
    line: lineRows.length * body * 1.12,
    closing: closingRows.length * note * 1.2 + 2 * poster.cqi(CLOSING_PAD),
  }
  const at = stackLayout(heights, poster.cqi(1), poster.cqb(1))

  // What is left of the slip after both cuts.
  const taken = at.boards.height * Math.min(0.6, list[0].share + list[1].share)
  const slip = { x: poster.cqi(SLIP.x), y: at.boards.y + taken, width: poster.cqi(SLIP.to - SLIP.x), height: at.boards.height - taken }
  const { ink } = poster.placard(slip)
  const inner = { x: slip.x + pad, width: slip.width - 2 * pad, color: ink }
  const arrived = shares ? [] : [{ text: formatColones(net(deductions)), max: 75 }]
  const wordsHeight = poster.fitted(SLIP_AFTER, { ...inner, x: OFF, y: 0, size: 'title' }).bottom
  const amountHeight = arrived.length > 0 ? poster.fitted(arrived, { ...inner, x: OFF, y: 0, size: 'lead', weight: 800 }).bottom + poster.cqb(1.6) : 0
  const top = slip.y + (slip.height - wordsHeight - amountHeight) / 2
  poster.fitted(SLIP_AFTER, { ...inner, y: top, size: 'title' })
  if (arrived.length > 0) poster.fitted(arrived, { ...inner, y: top + wordsHeight + poster.cqb(1.6), size: 'lead', weight: 800 })

  list.forEach((cut, index) => {
    const box = { x: poster.cqi(CUT_COLUMN.x), y: at.boards.y + CUTS[index].y * at.boards.height, width: poster.cqi(CUT_COLUMN.to - CUT_COLUMN.x), height: CUTS[index].h * at.boards.height }
    const { ink: colour } = poster.placard(box, 'accent')
    const column = { x: box.x + poster.cqi(3), width: box.width - poster.cqi(6), color: colour }
    const amount = shares ? [] : [{ text: formatColones(cut.amount), max: 75 }]
    const gap = poster.cqb(1.2)
    const word = poster.fitted([cut.word], { ...column, x: OFF, y: 0 }).bottom
    const amountBlock = amount.length > 0 ? poster.fitted(amount, { ...column, x: OFF, y: 0, size: 'lead', weight: 800 }).bottom + gap : 0
    const noteLine = note * 1.2
    let y = box.y + (box.height - word - amountBlock - gap - cut.note.length * noteLine) / 2
    poster.fitted([cut.word], { ...column, y })
    y += word + gap
    if (amount.length > 0) {
      poster.fitted(amount, { ...column, y, size: 'lead', weight: 800 })
      y += amountBlock
    }
    // A tag per line, with the room the story gives them past the board's padding.
    cut.note.forEach((text, n) => poster.tag(text, { x: column.x, y: y + n * noteLine, maxWidth: column.width + poster.cqi(2), color: colour }))
  })

  // The figure slot: the amount nobody saw, or its share of the salary.
  poster.fitted(figure, { y: at.figure, size: 'figure' })
  poster.fitted([UNSEEN_WORDS], { y: at.words })
  poster.text(ESTIMATE, { ...estimate, x: poster.gutter, y: at.estimate })
  // The two sentences: on one line with room, else on their two halves.
  lineRows.forEach((text, n) => {
    poster.text(text, { x: poster.gutter, y: at.line + n * body * 1.12 + posterLineShift(poster, 'body', 700, body), maxWidth: frame + 1, size: 'body', weight: 700, maxLines: 1 })
  })

  // The closing board is as wide as its longest line.
  const longest = Math.max(...closingRows.map(widthAt(note)))
  const board = { x: poster.gutter, y: at.closing, width: longest + 2 * pad, height: heights.closing }
  const { ink: closingInk } = poster.placard(board)
  const first = board.y + poster.cqi(CLOSING_PAD) + posterLineShift(poster, 'body', 700, note, 1.2)
  closingRows.forEach((text, n) => poster.text(text, { x: board.x + pad, y: first + n * note * 1.2, maxWidth: longest + 1, size: 'note', weight: 700, lineHeight: 1.2, maxLines: 1, color: closingInk }))
  poster.footer()
}
