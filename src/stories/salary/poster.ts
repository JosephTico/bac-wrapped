import type { WrappedData } from '../../insights/types'
import type { Poster, PosterOptions } from '../../share/poster'
import { BAR_LABELS, bars, END, REST_BAR, rows, tag, WORDS } from './copy'

const OFF = -99999

/**
 * Amounts are private on this story: unless the person turns `Mostrar
 * montos` on, the poster leaves out the tag and the typical pay and names the
 * aguinaldo and the FCL without their amounts.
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
  // `Poster.counter` measures its digits with whatever baseline the last text left on the canvas.
  poster.ctx.textBaseline = 'alphabetic'
  poster.counter(salary.paydays, { ...board, x: board.x + poster.cqi(2), width: board.width - poster.cqi(4) }, ink)
  const words = { x: poster.cqi(42), width: end - poster.cqi(42) }
  const height = poster.fitted(WORDS, { ...words, x: OFF, y: 0 }).bottom
  poster.fitted(WORDS, { ...words, y: board.y + (board.height - height) / 2 })
  if (!discreet) poster.tag(tag(salary), { y: poster.cqb(32), maxWidth: end - poster.gutter })

  let y = poster.cqb(38)
  for (const row of rows(salary)) {
    const middle = y + poster.cqb(2.25)
    const phrase = { y: middle - (body * 1.12) / 2, size: 'body', weight: 700, maxLines: 1, minSize: body * 0.75 } as const
    if (discreet && row.id !== 'raise') {
      if (row.discreet === null) continue
      poster.text(row.discreet, { ...phrase, maxWidth: end - poster.gutter })
    } else {
      const measured = poster.sticker(row.sticker, { x: OFF, y: OFF })
      const sticker = poster.sticker(row.sticker, { x: poster.gutter, y: middle - measured.height / 2 })
      const x = sticker.x + sticker.width + poster.cqi(2.4)
      poster.text(row.phrase, { ...phrase, x, maxWidth: end - x })
    }
    y += poster.cqb(5)
  }

  const payday = bars(salary)
  if (payday) {
    const note = poster.size('note')
    const bar = (top: number, length: number, tone: 'cream' | 'cobalt', label: string) => {
      const box = { x: poster.gutter, y: poster.cqb(top), width: poster.cqi(length), height: poster.cqb(5) }
      const { ink: colour } = poster.placard(box, tone)
      poster.text(label, { x: box.x + poster.cqi(3), y: box.y + (box.height - note) / 2, size: 'note', weight: 700, color: colour, maxLines: 1, maxWidth: box.width - poster.cqi(4) })
      return box
    }
    bar(63, REST_BAR, 'cream', BAR_LABELS.rest)
    const pay = bar(70, payday.length, 'cobalt', BAR_LABELS.payday)
    const measured = poster.sticker(payday.sticker, { x: OFF, y: OFF, size: 'note', tone: 'cream' })
    // Inside the end of the bar when the label leaves room, otherwise just after it.
    const inside = pay.width >= poster.cqi(40)
    const x = inside ? pay.x + pay.width - poster.cqi(1.2) - measured.width : pay.x + pay.width + poster.cqi(1.6)
    poster.sticker(payday.sticker, { x, y: pay.y + (pay.height - measured.height) / 2, size: 'note', tone: inside ? 'cream' : 'ink-on-board' })
    poster.text(payday.sentence, { y: poster.cqb(78), size: 'body', maxWidth: end - poster.gutter })
  }
  poster.footer()
}
