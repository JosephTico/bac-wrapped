import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { CLAIM, columns, COLUMNS_HEIGHT, COLUMNS_TOP, dayName, weekendLine } from './copy'

export function poster(p: Poster, data: WrappedData): void {
  const weekdays = data.weekdays
  if (!weekdays) return
  const { ctx } = p
  p.background()
  p.livery('sweep')
  const name = p.fitted([dayName(weekdays)], { y: p.cqb(14), size: 'mega' })
  p.text(CLAIM, { y: name.bottom + p.cqb(1.4), weight: 700, maxLines: 1 })

  const gap = p.cqi(1.5)
  const width = (p.cqi(88) - 6 * gap) / 7
  const baseline = p.cqb(COLUMNS_TOP + COLUMNS_HEIGHT)
  columns(weekdays).forEach((column, index) => {
    const x = p.gutter + index * (width + gap)
    const height = p.cqb(column.height)
    ctx.fillStyle = p.color(column.busiest ? '--color-accent' : '--color-surface')
    ctx.beginPath()
    ctx.roundRect(x, baseline - height, width, height, p.cqi(1.6))
    ctx.fill()
    const centred = { x, maxWidth: width, font: 'mono', align: 'center', maxLines: 1 } as const
    p.text(column.count, { ...centred, y: baseline - height + p.cqi(1), size: p.cqi(3), weight: 700, lineHeight: 1, color: column.busiest ? '--color-on-accent' : '--color-on-surface' })
    p.text(column.letter, { ...centred, y: p.cqb(62), size: 'note', weight: 500 })
  })

  p.text(weekendLine(weekdays), { y: p.cqb(66), size: 'body', maxWidth: p.cqi(80) })
  p.footer()
}
