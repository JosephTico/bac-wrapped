import { formatMoneyValue } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { CLAIM, merchant, smallest, streak, tags } from './copy'

export function poster(p: Poster, data: WrappedData): void {
  const extremes = data.extremes
  if (!extremes) return
  const { ctx } = p
  p.background()
  p.livery('arc')
  p.fitted(CLAIM, { y: p.cqb(13), width: p.cqi(80) })

  const pad = p.cqi(4)
  const inner = { x: p.gutter + pad, width: p.cqi(80) - 2 * pad }
  const amount = p.money(formatMoneyValue(extremes.biggest.money))
  const name = merchant(extremes)
  // The date and the city are two tags: on one line, or the city under the date.
  const foot = tags(extremes)
  const tagLine = p.size('note') * 1.2
  const footHeight = tagLine * (foot.stacked ? 2 : 1) + (foot.stacked ? p.cqb(0.6) : 0)
  // With the amount hidden the board is the merchant and its tags, and only as tall as they are.
  const nameHeight = p.fitted([name.text], { ...inner, x: -99999, y: 0, size: name.size }).bottom
  const board = { x: p.gutter, y: p.cqb(27), width: p.cqi(80), height: amount === null ? p.cqi(3.5) + nameHeight + p.cqi(4.5) + footHeight + p.cqi(3.5) : p.cqb(29) }
  const { ink } = p.placard(board)
  const nameY = amount === null ? board.y + p.cqi(3.5) : p.fitted([amount], { ...inner, y: board.y + p.cqi(3.5), size: p.cqi(24), color: ink }).bottom + p.cqi(4.5)
  p.fitted([name.text], { ...inner, y: nameY, size: name.size, color: ink })
  const footY = board.y + board.height - p.cqi(3.5) - footHeight
  p.tag(foot.date, { x: inner.x, maxWidth: inner.width, y: footY, color: ink })
  if (foot.city) p.tag(foot.city, { x: inner.x, maxWidth: inner.width, y: foot.stacked ? footY + tagLine + p.cqb(0.6) : footY, align: foot.stacked ? 'start' : 'end', color: ink })

  // The smallest purchase on a board as wide as its longest line. Its sentence is about a sum, so it goes with the amounts and what follows moves up.
  let y = amount === null ? board.y + board.height + p.cqb(4) : p.cqb(60)
  const [before, least, after] = smallest(extremes)
  const small = p.money(least)
  if (small !== null) {
    const sentence = before + small + after
    const size = p.size('body')
    const inset = size * 0.9
    const set = { maxWidth: p.cqi(88) - 2 * inset, size: 'body', weight: 700, lineHeight: 1.15 } as const
    // Laid out off-canvas first to size the board.
    const probe = p.text(sentence, { ...set, x: -99999, y: 0 })
    ctx.font = `700 ${size}px ${p.family('body')}`
    const strip = { x: p.gutter, y, width: Math.max(...probe.lines.map((line) => ctx.measureText(line).width)) + 2 * inset, height: probe.bottom + size * 0.92 }
    p.placard(strip, 'accent')
    p.text(sentence, { ...set, x: strip.x + inset, y: strip.y + size * 0.5, color: '--color-on-accent' })
    y = strip.y + strip.height + p.cqb(2)
  }

  const run = streak(extremes)
  if (run) p.text(run, { y, size: 'body' })
  p.footer()
}
