import { formatMoneyValue } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { CLAIM, lines, merchant, smallest, tag } from './copy'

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
  p.tag(tag(extremes), { x: inner.x, maxWidth: inner.width, y: board.y + board.height - p.cqi(3.5) - p.size('note') * 1.2, color: ink })

  // The strip is as wide as its sentence, up to the gutters.
  const [before, amount, after] = smallest(extremes)
  const sentence = before + p.money(amount) + after
  const size = p.size('body')
  const inset = size
  ctx.font = `700 ${size}px ${p.family('body')}`
  const strip = { x: p.gutter, y: p.cqb(60), width: Math.min(p.cqi(88), ctx.measureText(sentence).width + 2 * inset), height: size * 2.02 }
  ctx.fillStyle = p.color('--color-accent')
  ctx.beginPath()
  ctx.roundRect(strip.x, strip.y, strip.width, strip.height, strip.height / 2)
  ctx.fill()
  p.text(sentence, { x: strip.x + inset, maxWidth: strip.width - 2 * inset, y: strip.y + size * 0.52, size: 'body', weight: 700, color: '--color-on-accent', maxLines: 1 })

  let y = p.cqb(70)
  for (const line of lines(extremes)) y = p.text(line, { y, size: 'body' }).bottom + p.cqb(2.2)
  p.footer()
}
