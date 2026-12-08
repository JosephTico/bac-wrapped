import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { BOARD, opener, persona, titleLines } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const { title, reason } = persona(data)
  const pad = poster.cqi(4)
  const board = { x: poster.gutter, y: poster.cqb(BOARD.y), width: poster.cqi(BOARD.to - 6), height: poster.cqb(BOARD.h) }
  poster.background()
  poster.livery('sweep')
  poster.livery('arc')
  poster.text(opener(data), { y: poster.cqb(14), maxWidth: board.width })

  const { ink } = poster.placard(board, 'sun')
  const { lines, size } = titleLines(title)
  const block = { width: board.width - 2 * pad, size, color: ink }
  // Measured off the canvas first, so the title sits in the middle of the board.
  const height = poster.fitted(lines, { ...block, x: -99999, y: 0 }).bottom
  poster.fitted(lines, { ...block, x: board.x + pad, y: board.y + (board.height - height) / 2 })

  poster.text(reason, { y: poster.cqb(54), size: 'body' })
  poster.footer()
}
