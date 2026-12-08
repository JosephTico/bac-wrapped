import { formatPercent } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterName } from '../top-merchant/poster-parts'
import { boards, COLUMN, detail, DETAIL_FROM, HEADLINE_FROM, heights } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const list = boards(data)
  poster.background()
  poster.livery('rail')
  let y = poster.cqb(COLUMN.top)
  heights(list, null).forEach((height, index) => {
    const board = list[index]
    const box = { x: poster.gutter, y, width: poster.cqi(78), height: poster.cqb(height) }
    y += box.height
    const { ink } = poster.placard(box, board.tone)
    const small = height < HEADLINE_FROM
    const pad = poster.cqi(small ? 1.7 : 2.5)
    const line = poster.cqi(small ? 6.2 : 9.4)
    const inner = { x: box.x + poster.cqi(4), end: box.x + box.width - poster.cqi(4) }

    const share = formatPercent(board.share)
    const size = small ? 'note' : 'body'
    const pill = poster.sticker(share, { x: -99999, y: 0, size, tone: board.sticker })
    poster.sticker(share, { x: inner.end - pill.width, y: box.y + pad + (line - pill.height) / 2, size, tone: board.sticker })
    posterName(
      poster,
      board.label,
      { x: inner.x, y: box.y + pad, width: inner.end - pill.width - poster.cqi(3) - inner.x, height: line },
      small ? ['title', 'lead', 'body'] : ['headline', 'title', 'lead'],
      { color: ink, valign: 'center' },
    )
    if (height >= DETAIL_FROM) {
      const [amount, where] = detail(board)
      poster.text(poster.money(amount) + where, { x: inner.x, y: box.y + pad + line + poster.cqi(2), maxWidth: inner.end - inner.x, size: 'note', weight: 700, color: ink, maxLines: 1 })
    }
  })
  poster.footer()
}
