import { formatCount } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterName } from '../top-merchant/poster-parts'
import { lines, NAME_TO, PER_ROW, punches, regular, SPOTS, word } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const merchant = regular(data)
  poster.background()
  poster.livery('arc')
  if (merchant) {
    const { ctx } = poster
    const width = poster.cqi(88)
    const nameBox = { x: poster.gutter, y: poster.cqb(18), width: poster.cqi(NAME_TO - 6), height: poster.cqb(16) }
    posterName(poster, merchant.name.toLocaleUpperCase('es'), nameBox, ['figure', 'headline', 'title', 'lead'], { valign: 'end' })

    // The punch card: spots spread edge to edge inside the card's padding.
    const card = { x: poster.gutter, y: poster.cqb(38), width, height: poster.cqb(24) }
    poster.placard(card, 'cream')
    const { punched, more } = punches(merchant.count)
    const pad = poster.cqi(4)
    const size = poster.cqi(5.4)
    const cell = (card.width - 2 * pad) / PER_ROW
    const rowCount = SPOTS / PER_ROW
    const pitch = (card.height - 2 * pad - size) / (rowCount - 1)
    const spot = poster.color('color-mix(in oklch, var(--vinyl-ink) 9%, var(--vinyl-cream))')
    const hole = poster.color('--color-bg')
    for (let index = 0; index < SPOTS; index++) {
      const x = card.x + pad + cell * ((index % PER_ROW) + 0.5)
      const y = card.y + pad + size / 2 + pitch * Math.floor(index / PER_ROW)
      if (more && index === SPOTS - 1) {
        const pill = poster.sticker(more, { x: -99999, y: 0, size: 'note', tone: 'ink' })
        poster.sticker(more, { x: card.x + card.width - pad - pill.width, y: y - pill.height / 2, size: 'note', tone: 'ink' })
        continue
      }
      ctx.fillStyle = index < punched ? hole : spot
      ctx.beginPath()
      ctx.arc(x, y, size / 2, 0, Math.PI * 2)
      ctx.fill()
    }

    // Figure and word share the baseline at y 73.
    const baseline = poster.cqb(73)
    const figure = formatCount(merchant.count)
    const figureSize = poster.size('figure')
    ctx.save()
    ctx.font = `900 ${figureSize}px ${poster.family('display')}`
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${figureSize * -0.02}px`
    ctx.fillStyle = poster.color('--color-fg')
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const figureWidth = ctx.measureText(figure).width
    ctx.fillText(figure, poster.gutter, baseline)
    ctx.restore()
    const wordX = poster.gutter + figureWidth + poster.cqi(3)
    const wordWidth = width - figureWidth - poster.cqi(3)
    const wordHeight = poster.fitted([word(merchant.count)], { x: -99999, y: 0, width: wordWidth }).bottom
    poster.fitted([word(merchant.count)], { x: wordX, y: baseline - wordHeight, width: wordWidth })

    // As in the story: a line that would come within a step of the share bar is left out.
    let y = poster.cqb(77)
    const step = poster.size('body') * 1.12 + poster.cqi(2.2)
    for (const [amount, rest] of lines(data, merchant)) {
      if (y + poster.size('body') * 1.12 > poster.cqb(87)) break
      poster.text((amount && poster.money(amount)) + rest, { y, size: 'body', maxLines: 1 })
      y += step
    }
  }
  poster.footer()
}
