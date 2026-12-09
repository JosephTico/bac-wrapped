import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterLineShift } from '../kit/poster-parts'
import { cards, line, LINE_GAP, placePlan, STACK_TOP, STRIP, tilt, TONES } from './copy'

/**
 * The product sticker, ending at `right`, with its letters at `stretch`
 * percent width. The canvas has no width axis between its keywords, so the
 * letters are scaled from the sticker's own 75.
 */
function sticker(p: Poster, text: string, right: number, y: number, stretch: number, tone: 'fluor' | 'cream'): void {
  const { ctx } = p
  const size = p.size('note')
  const height = size * 1.6
  ctx.save()
  ctx.font = `800 ${size}px ${p.family('display')}`
  if ('fontStretch' in ctx) ctx.fontStretch = 'condensed'
  const width = (ctx.measureText(text).width * stretch) / 75 + size * 1.4
  ctx.fillStyle = p.color(`--vinyl-${tone}`)
  ctx.beginPath()
  ctx.roundRect(right - width, y, width, height, height / 2)
  ctx.fill()
  ctx.fillStyle = p.color('--vinyl-ink')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.translate(right - width / 2, y + (height + ctx.measureText('H').actualBoundingBoxAscent) / 2)
  ctx.scale(stretch / 75, 1)
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

export function poster(p: Poster, data: WrappedData): void {
  const stats = data.cards
  if (!stats) return
  const { ctx } = p
  const list = cards(stats, data.banks)
  const behind = list.length - 1
  p.background()
  p.livery('chevron')

  const width = p.cqi(78)
  const height = width / 1.586
  const note = p.size('note')
  // Back to front, so each card covers all but a strip of the one behind it.
  for (let slot = list.length - 1; slot >= 0; slot--) {
    const card = list[slot]
    const tone = TONES[slot]
    const box = { x: p.gutter + slot * p.cqi(2), y: p.cqb(STACK_TOP + slot * STRIP), width, height }
    const inner = { x: box.x + p.cqi(4), maxWidth: width - p.cqi(8) }
    ctx.save()
    ctx.translate(box.x + width / 2, box.y + height / 2)
    ctx.rotate((tilt(slot) * Math.PI) / 180)
    ctx.translate(-(box.x + width / 2), -(box.y + height / 2))
    const { ink } = p.placard(box, tone.board)
    // Its kind or brand stands in for the masked label: a poster carries no card digits.
    p.text(card.name, { ...inner, y: box.y + p.cqi(3.6), size: 'note', font: 'mono', weight: 700, color: ink, maxLines: 1 })
    if (card.plan) {
      ctx.font = `700 ${note}px ${p.family('mono')}`
      const brand = ctx.measureText(card.name).width
      ctx.font = `500 ${note}px ${p.family('mono')}`
      const lineWidth = ctx.measureText(card.plan).width + card.plan.length * note * 0.04
      // Measured off-canvas, as the story measures its hidden rulers.
      const wide = p.sticker(card.plan, { x: -9999, y: -9999, size: 'note' }).width
      const padding = note * 1.4
      const spot = placePlan({ inner: inner.maxWidth, room: inner.maxWidth - brand - p.cqi(3), wide, narrow: padding + ((wide - padding) * 50) / 75, line: lineWidth })
      if (spot.where === 'beside') sticker(p, card.plan, inner.x + inner.maxWidth, box.y + p.cqi(3), spot.stretch, tone.sticker)
      else if (spot.where === 'line') p.tag(card.plan, { ...inner, y: box.y + p.cqi(3.6) + note * 1.2 + p.cqi(1.2), color: ink })
    }
    // From the foot up: where the card mostly went, then the figure with its count on one baseline.
    const foot = box.y + height - p.cqi(2.6)
    const baseline = card.merchant ? foot - note * 1.2 - p.cqi(1.2) : foot
    if (card.merchant) p.text(card.merchant, { ...inner, y: foot - note * 1.2, size: 'note', weight: 500, lineHeight: 1.2, color: ink, maxLines: 1 })
    const figure = p.cqi(10)
    p.fitted([card.figure], { x: inner.x, y: baseline - figure * 0.7, width: width / 2, size: figure, color: ink })
    // The count stands on the figure's baseline: its line box starts that far above it.
    p.tag(card.count, { ...inner, y: baseline - note * 0.95 - posterLineShift(p, 'mono', 500, note, 1.2), align: 'end', color: ink })
    ctx.restore()
  }

  // The line under the stack is about a sum: it goes with the amounts.
  const [before, amount, after] = line(stats)
  const sum = p.money(amount)
  if (sum !== null) p.text(before + sum + after, { y: p.cqb(STACK_TOP + behind * STRIP + LINE_GAP) + height, size: 'body', maxWidth: p.cqi(88) })
  p.footer()
}
