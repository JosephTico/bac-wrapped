import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { claim, lines, tag } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  // The board and the first claim line end at x 86, clear of the arc.
  const board = { x: poster.gutter, y: poster.cqb(22), width: poster.cqi(80), height: poster.cqb(24) }
  const [first, second] = claim(data.totals.purchases)
  poster.background()
  poster.livery('arc')
  const { ink } = poster.placard(board)
  poster.counter(data.totals.purchases, { ...board, x: board.x + poster.cqi(4), width: board.width - poster.cqi(8) }, ink)
  poster.fitted([first], { x: poster.gutter, y: poster.cqb(49), width: poster.cqi(80), size: 'title' })
  poster.fitted([second], { x: poster.gutter, y: poster.cqb(54), width: poster.cqi(88), size: poster.cqi(17) })
  poster.tag(tag(data), { y: poster.cqb(63) })
  let y = poster.cqb(70)
  for (const line of lines(data)) y = poster.text(line, { y, size: 'body', maxLines: 2 }).bottom + poster.cqi(3)
  poster.footer()
}
