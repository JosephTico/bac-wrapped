import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { layout, line, more, PER_MONTH, rows } from './copy'

export function poster(p: Poster, data: WrappedData): void {
  const subscriptions = data.subscriptions
  if (!subscriptions) return
  const { ctx } = p
  const list = rows(subscriptions)
  const place = layout(subscriptions)
  p.background()
  p.livery('speed')

  const rowHeight = p.cqb(place.row)
  const board = { x: p.gutter, y: p.cqb(place.top), width: p.cqi(88), height: rowHeight * list.length }
  const { ink } = p.placard(board)
  const pad = p.cqi(3)
  const body = p.size('body')
  const note = p.size('note')
  list.forEach((row, index) => {
    const top = board.y + index * rowHeight
    if (index > 0) {
      ctx.fillStyle = p.color(`color-mix(in oklch, var(${ink}) 22%, transparent)`)
      ctx.fillRect(board.x, top, board.width, 2)
    }
    // Cap height of the fitted line: 0.7 of its size, close enough to centre it in the row.
    const cap = p.size(row.size) * 0.7
    p.fitted([row.merchant], { x: board.x + pad, y: top + (rowHeight - cap) / 2, width: p.cqi(43), size: row.size, color: ink })
    const end = { x: board.x + pad + p.cqi(46), maxWidth: board.width - 2 * pad - p.cqi(46), align: 'end', color: ink, maxLines: 1 } as const
    const stack = body * 1.1 + p.cqb(0.3) + note * 1.2
    const y = top + (rowHeight - stack) / 2
    p.text(`${p.money(row.price)} ${PER_MONTH}`, { ...end, y, size: 'body', weight: 700 })
    p.tag(row.months, { ...end, y: y + body * 1.1 + p.cqb(0.3) })
  })

  const extra = more(subscriptions)
  if (extra) p.tag(extra, { y: p.cqb(place.more) })

  const figure = p.fitted([p.money(formatColones(subscriptions.monthlyCrc))], { y: p.cqb(place.figure), width: p.cqi(64), size: 'figure' })
  const unit = p.size('lead')
  ctx.font = `800 ${unit}px ${p.family('display')}`
  if ('fontStretch' in ctx) ctx.fontStretch = 'condensed'
  ctx.fillStyle = p.color('--color-fg')
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(PER_MONTH, p.cqi(72), figure.bottom)
  if ('fontStretch' in ctx) ctx.fontStretch = 'normal'

  const [before, amount, after] = line(subscriptions)
  p.text(before + p.money(amount) + after, { y: p.cqb(place.line), size: 'body' })
  p.footer()
}
