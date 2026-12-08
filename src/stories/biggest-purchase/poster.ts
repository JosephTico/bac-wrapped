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
  const board = { x: p.gutter, y: p.cqb(27), width: p.cqi(80), height: p.cqb(29) }
  const inner = { x: board.x + pad, width: board.width - 2 * pad }
  const { ink } = p.placard(board)
  const figure = p.fitted([p.money(formatMoneyValue(extremes.biggest.money))], { ...inner, y: board.y + p.cqi(3.5), size: p.cqi(24), color: ink })
  const name = merchant(extremes)
  p.fitted([name.text], { ...inner, y: figure.bottom + p.cqi(4.5), size: name.size, color: ink })
  // The date and the city are two tags: on one line, or the city under the date.
  const foot = tags(extremes)
  const tagLine = p.size('note') * 1.2
  const footY = board.y + board.height - p.cqi(3.5) - tagLine * (foot.stacked ? 2 : 1) - (foot.stacked ? p.cqb(0.6) : 0)
  p.tag(foot.date, { x: inner.x, maxWidth: inner.width, y: footY, color: ink })
  if (foot.city) p.tag(foot.city, { x: inner.x, maxWidth: inner.width, y: foot.stacked ? footY + tagLine + p.cqb(0.6) : footY, align: foot.stacked ? 'start' : 'end', color: ink })

  // The smallest purchase on a board as wide as its longest line. Laid out off-canvas first to size the board.
  const [before, amount, after] = smallest(extremes)
  const sentence = before + p.money(amount) + after
  const size = p.size('body')
  const inset = size * 0.9
  const set = { maxWidth: p.cqi(88) - 2 * inset, size: 'body', weight: 700, lineHeight: 1.15 } as const
  const probe = p.text(sentence, { ...set, x: -99999, y: 0 })
  ctx.font = `700 ${size}px ${p.family('body')}`
  const strip = { x: p.gutter, y: p.cqb(60), width: Math.max(...probe.lines.map((line) => ctx.measureText(line).width)) + 2 * inset, height: probe.bottom + size * 0.92 }
  p.placard(strip, 'accent')
  p.text(sentence, { ...set, x: strip.x + inset, y: strip.y + size * 0.5, color: '--color-on-accent' })

  const run = streak(extremes)
  if (run) p.text(run, { y: strip.y + strip.height + p.cqb(2), size: 'body' })
  p.footer()
}
