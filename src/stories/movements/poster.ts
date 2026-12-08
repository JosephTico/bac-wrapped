import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { lines, tag, WORD } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const board = { x: poster.gutter, y: poster.cqb(26), width: poster.cqi(88), height: poster.cqb(26) }
  const [days, purchases] = lines(data)
  poster.background()
  poster.livery('arc')
  const { ink } = poster.placard(board)
  poster.counter(data.totals.movements, { ...board, x: board.x + poster.cqi(4), width: board.width - poster.cqi(8) }, ink)
  poster.fitted([WORD], { y: poster.cqb(54) })
  poster.tag(tag(data), { y: poster.cqb(62) })
  poster.text(days, { y: poster.cqb(68) })
  poster.text(purchases, { y: poster.cqb(73) })
  poster.footer()
}
