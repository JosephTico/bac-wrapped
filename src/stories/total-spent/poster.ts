import { formatColones, formatCount } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { lines, REACTIONS, stickers, tag, unit, unitParts } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const centre = poster.width / 2
  poster.background()
  poster.livery('chevron', { sets: 2 })

  const board = { x: poster.gutter, y: poster.cqb(25), width: poster.cqi(88), height: poster.cqb(8) }
  const { ink } = poster.placard(board, 'accent')
  poster.fitted([REACTIONS[3]], { x: board.x + poster.cqi(4), y: board.y + poster.cqi(4), width: board.width - poster.cqi(8), color: ink, align: 'center' })

  const total = poster.money(formatColones(data.totals.spent.totalCrc))
  if (total === null) {
    // The whole story is a sum. Hidden, the poster keeps what the story counts beside it: how many purchases, and between which dates.
    const [, purchases, words] = unitParts(data)
    poster.fitted([formatCount(purchases)], { y: poster.cqb(39), size: 'figure', align: 'center' })
    poster.text(words.trim(), { y: poster.cqb(52), align: 'center' })
    poster.tag(tag(data), { y: poster.cqb(56), align: 'center' })
    poster.footer()
    return
  }
  poster.fitted([total], { y: poster.cqb(39), size: 'figure', align: 'center' })
  poster.text(unit(data), { y: poster.cqb(52), align: 'center' })
  poster.tag(tag(data), { y: poster.cqb(56), align: 'center' })

  const amounts = stickers(data)
  const gap = poster.cqi(2)
  // Measure off-canvas first so the row can be centred.
  const widths = amounts.map((amount) => poster.sticker(amount, { x: -9999, y: -9999, size: 'lead' }).width)
  let x = centre - (widths.reduce((sum, width) => sum + width, 0) + gap * (amounts.length - 1)) / 2
  amounts.forEach((amount, index) => {
    poster.sticker(amount, { x, y: poster.cqb(61), size: 'lead' })
    x += widths[index] + gap
  })

  lines(data).forEach(([amount, rest], index) => {
    poster.text(amount + rest, { y: poster.cqb(68 + index * 4.5), align: 'center' })
  })
  poster.footer()
}
