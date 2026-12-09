import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { CARD, categoryLabel, lines, name, RANK, tag, TAGS, topMerchant } from './copy'
import { posterHoles, posterLineShift, posterName, posterTracked } from '../kit'

export function poster(poster: Poster, data: WrappedData): void {
  const merchant = topMerchant(data)
  poster.background()
  poster.livery('rail')
  if (merchant) {
    const card = { x: poster.cqi(CARD.x), y: poster.cqb(CARD.y), width: poster.cqi(CARD.to - CARD.x), height: poster.cqb(CARD.h) }
    const inner = { x: card.x + poster.cqi(4), width: card.width - poster.cqi(8) }
    const gap = poster.cqi(2.5)
    const { ink } = poster.placard(card)
    posterHoles(poster, card)

    // The foot is laid out upward from the card's lower edge: tag, figure, sticker.
    const [count, dates] = tag(merchant)
    const tagSize = poster.cqi(TAGS.size)
    const tagLine = tagSize * TAGS.leading
    const tagY = card.y + card.height - poster.cqi(4) - 2 * tagLine - poster.cqi(TAGS.gap)
    const tagShift = posterLineShift(poster, 'mono', 500, tagSize, TAGS.leading)
    posterTracked(poster, tagSize, () => {
      ;[count, dates].forEach((text, index) => {
        const y = tagY + index * (tagLine + poster.cqi(TAGS.gap)) + tagShift
        poster.text(text, { x: inner.x, y, maxWidth: inner.width, font: 'mono', weight: 500, size: tagSize, lineHeight: TAGS.leading, maxLines: 1, minSize: tagSize * 0.7, color: ink })
      })
    })
    // With the amount hidden the name takes the figure's room, in the middle of what the card has left.
    const amount = poster.money(formatColones(merchant.total.totalCrc))
    let footTop = tagY
    if (amount !== null) {
      const figureHeight = poster.fitted([amount], { x: -99999, y: 0, width: inner.width }).bottom
      footTop = tagY - gap - figureHeight
      poster.fitted([amount], { x: inner.x, y: footTop, width: inner.width, color: ink })
    }

    // The claim at the top end corner, under the line of the holes.
    const rank = poster.sticker(RANK, { x: -99999, y: 0, tone: 'ground' })
    poster.sticker(RANK, { x: inner.x + inner.width - rank.width, y: card.y + poster.cqi(5.5), tone: 'ground' })
    // The name hangs under it, as tall as the foot leaves free, with its sticker under it.
    const nameTop = card.y + poster.cqi(5.5) + rank.height + gap
    const room = amount === null ? footTop - gap - nameTop - poster.cqi(12) : Math.min(poster.cqb(20), card.height - poster.cqi(51))
    const nameBox = { x: inner.x, y: nameTop, width: inner.width, height: room }
    const drawn = posterName(poster, name(merchant), nameBox, ['figure', 'headline', 'title', 'lead'], { color: ink, valign: amount === null ? 'center' : 'start' })
    const label = categoryLabel(data, merchant)
    // The card's own colours turned over: the board's colour with its ink.
    if (label) poster.sticker(label, { x: inner.x, y: drawn.bottom + gap, tone: 'ground' })

    lines(merchant).forEach((line, index) => poster.text(line, { x: poster.gutter, y: poster.cqb(CARD.lines[index]), maxWidth: poster.cqi(CARD.to - 6), maxLines: 2 }))
  }
  poster.footer()
}
