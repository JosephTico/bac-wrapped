import { formatCount } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterName } from '../kit'
import { lines, MORE_PAD, NAME_TO, PER_ROW, punches, regular, SPOTS, word } from './copy'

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
    const card = { x: poster.gutter, y: poster.cqb(38), width: poster.cqi(NAME_TO - 6), height: poster.cqb(24) }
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
        const pill = { size: 'note', pad: MORE_PAD, tone: 'ink' } as const
        const { width, height } = poster.sticker(more, { ...pill, x: -99999, y: 0 })
        poster.sticker(more, { ...pill, x: card.x + card.width - pad - width, y: y - height / 2 })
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
    const wordHeight = poster.fitted([word(merchant)], { x: -99999, y: 0, width: wordWidth }).bottom
    poster.fitted([word(merchant)], { x: wordX, y: baseline - wordHeight, width: wordWidth })

    // One stack, as in the story.
    let y = poster.cqb(77)
    for (const line of lines(data, merchant)) y = poster.text(line, { x: poster.gutter, y, maxWidth: width, size: 'body', maxLines: 2 }).bottom + poster.cqb(1.7)
  }
  poster.footer()
}
