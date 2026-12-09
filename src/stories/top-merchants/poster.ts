import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterAmount, posterName } from '../kit'
import { HEADING, rowBox, rows, STACK_TOP, TONES } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const list = rows(data)
  poster.background()
  poster.livery('speed')
  poster.fitted([HEADING], { x: poster.gutter, y: poster.cqb(13), width: poster.cqi(88) })
  // From the last row up, so each row overlaps the one below it.
  for (let index = list.length - 1; index >= 0; index--) {
    const merchant = list[index]
    const { top, height } = rowBox(index)
    const board = { x: poster.gutter, y: poster.cqb(STACK_TOP + top), width: poster.cqi(88), height: poster.cqb(height) }
    const middle = board.y + board.height / 2
    const { ink } = poster.placard(board, TONES[index])

    const rankSize = index === 0 ? 'lead' : 'body'
    const rank = poster.sticker(String(index + 1), { x: board.x + poster.cqi(4), y: middle - poster.size(rankSize) * 0.8, size: rankSize, tone: 'ink' })
    const end = board.x + board.width - poster.cqi(4)
    // With amounts hidden the row is the name alone, and the name takes the room the amount had.
    const amount = poster.money(formatColones(merchant.total.totalCrc))
    const taken = amount === null ? 0 : posterAmount(poster, amount, { end, middle: middle + poster.size('lead') * 0.06, size: 'lead', color: ink }) + poster.cqi(3)

    const x = rank.x + rank.width + poster.cqi(3)
    const pad = poster.cqi(2.6)
    posterName(
      poster,
      merchant.name.toLocaleUpperCase('es'),
      { x, y: board.y + pad, width: end - taken - x, height: board.height - 2 * pad },
      index === 0 ? ['headline', 'title', 'lead'] : ['title', 'lead', 'body'],
      { color: ink, valign: 'center' },
    )
  }
  poster.footer()
}
