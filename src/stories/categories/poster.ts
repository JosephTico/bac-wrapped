import { formatColones, formatPercent } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterAmount, posterName } from '../kit'
import { boards, closing, COLUMN, HEADING, heights } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const list = boards(data)
  const width = poster.cqi(COLUMN.to - 6)
  poster.background()
  poster.livery('rail')
  poster.fitted([HEADING], { x: poster.gutter, y: poster.cqb(13), width })
  let y = poster.cqb(COLUMN.top)
  heights(list).forEach((height, index) => {
    const board = list[index]
    const box = { x: poster.gutter, y, width, height: poster.cqb(height) }
    y += box.height
    const { ink } = poster.placard(box, board.tone)
    const big = height >= COLUMN.big
    const middle = box.y + box.height / 2
    const start = box.x + poster.cqi(4)
    let end = box.x + box.width - poster.cqi(4)

    // From the end of the row: the share, the amount, and the label in what is left.
    const share = formatPercent(board.share)
    const pill = poster.sticker(share, { x: -99999, y: 0, size: 'note', tone: board.sticker })
    poster.sticker(share, { x: end - pill.width, y: middle - pill.height / 2, size: 'note', tone: board.sticker })
    end -= pill.width + poster.cqi(2.5)
    // With amounts hidden the row is the label and its share, and the label takes the room the amount had.
    const amount = poster.money(formatColones(board.totalCrc))
    if (amount !== null) end -= posterAmount(poster, amount, { end, middle: middle + poster.size('body') * 0.06, size: 'body', color: ink }) + poster.cqi(2.5)
    const line = poster.cqi(big ? 9.4 : 6.2)
    posterName(poster, board.label, { x: start, y: middle - line / 2, width: end - start, height: line }, big ? ['headline', 'title', 'lead'] : ['title', 'lead', 'body'], { color: ink, valign: 'center' })
  })
  const rest = closing(data)
  if (rest) poster.text(rest, { x: poster.gutter, maxWidth: width, y: y + poster.cqb(2), size: 'body', weight: 700 })
  poster.footer()
}
