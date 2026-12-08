import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { header, layout, more, places } from './copy'

export function poster(p: Poster, data: WrappedData): void {
  const travel = data.travel
  if (!travel) return
  const { ctx } = p
  const list = places(travel)
  const place = layout(list.length)
  p.background()
  p.livery('sweep')
  p.fitted(header(travel), { y: p.cqb(place.header) })

  const x = p.cqi(14)
  const width = p.cqi(80)
  const routeX = p.cqi(9)
  const rowHeight = p.cqb(place.row)
  const top = p.cqb(place.top)
  // Cap height of the names: 0.7 of their size, as in the story.
  const stopY = (p.size(place.size) * 0.7) / 2
  ctx.fillStyle = p.color('--color-fg')
  if (list.length > 1) ctx.fillRect(routeX - p.cqi(0.4), top + stopY, p.cqi(0.8), rowHeight * (list.length - 1))

  list.forEach((stop, index) => {
    const y = top + index * rowHeight
    ctx.fillStyle = p.color('--color-fg')
    ctx.beginPath()
    ctx.arc(routeX, y + stopY, p.cqi(1.5), 0, 2 * Math.PI)
    ctx.fill()
    const name = p.fitted([stop.name], { x, y, width, size: place.size })
    const spent = stop.count + p.money(stop.amount)
    const factsY = name.bottom + p.cqb(0.9)
    const tag = p.tag(stop.tag, { x, y: factsY, maxWidth: width })
    const spentY = stop.stacked ? tag.bottom + p.cqb(0.3) : factsY
    p.text(spent, { x, maxWidth: width, y: spentY, align: stop.stacked ? 'start' : 'end', size: 'note', weight: 700, lineHeight: 1.2, maxLines: 1 })
  })

  const extra = more(travel)
  if (extra) p.tag(extra, { x, y: top + rowHeight * list.length + p.cqb(0.4) })
  p.footer()
}
