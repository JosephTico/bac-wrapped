import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { cards, line, LINE_GAP, STACK_TOP, STRIP, tilt, TONES } from './copy'

export function poster(p: Poster, data: WrappedData): void {
  const stats = data.cards
  if (!stats) return
  const { ctx } = p
  const list = cards(stats)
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
    // The brand stands in for the masked label: a poster carries no card digits.
    p.text(card.brand, { ...inner, y: box.y + p.cqi(3.6), size: 'note', font: 'mono', weight: 700, color: ink, maxLines: 1 })
    if (card.plan) {
      const plan = p.sticker(card.plan, { x: -9999, y: -9999, size: 'note', tone: tone.sticker })
      p.sticker(card.plan, { x: box.x + width - p.cqi(4) - plan.width, y: box.y + p.cqi(3), size: 'note', tone: tone.sticker })
    }
    // From the foot up: where the card mostly went, then the figure with its count on one baseline.
    const foot = box.y + height - p.cqi(2.6)
    const baseline = card.merchant ? foot - note * 1.2 - p.cqi(1.2) : foot
    if (card.merchant) p.tag(card.merchant, { ...inner, y: foot - note * 1.2, color: ink })
    const figure = p.cqi(10)
    p.fitted([card.figure], { x: inner.x, y: baseline - figure * 0.7, width: width / 2, size: figure, color: ink })
    p.tag(card.count, { ...inner, y: baseline - note * 0.95, align: 'end', color: ink })
    ctx.restore()
  }

  const [before, amount, after] = line(stats)
  p.text(before + p.money(amount) + after, { y: p.cqb(STACK_TOP + behind * STRIP + LINE_GAP) + height, size: 'body', maxWidth: p.cqi(88) })
  p.footer()
}
