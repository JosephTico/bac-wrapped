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
  const between = p.cqi(2.5)
  const tagWidth = (text: string) => {
    ctx.font = `500 ${p.size('note')}px ${p.family('mono')}`
    return ctx.measureText(text).width
  }
  ctx.fillStyle = p.color('--color-fg')
  if (list.length > 1) ctx.fillRect(routeX - p.cqi(0.4), top + stopY, p.cqi(0.8), rowHeight * (list.length - 1))

  list.forEach((stop, index) => {
    const y = top + index * rowHeight
    ctx.fillStyle = p.color('--color-fg')
    ctx.beginPath()
    ctx.arc(routeX, y + stopY, p.cqi(1.5), 0, 2 * Math.PI)
    ctx.fill()
    const name = p.fitted([stop.name], { x, y, width, size: place.size })
    const factsY = name.bottom + p.cqb(0.9)
    // Two tags, the country and the date, side by side; the date is never the one that gives way.
    const dateWidth = tagWidth(stop.date)
    const countryRoom = width - dateWidth - between
    const dateX = stop.country ? x + Math.min(tagWidth(stop.country), countryRoom) + between : x
    if (stop.country) p.tag(stop.country, { x, y: factsY, maxWidth: countryRoom })
    const date = p.tag(stop.date, { x: dateX, y: factsY, maxWidth: x + width - dateX })
    // With amounts hidden a stop keeps its count of purchases.
    const sum = p.money(stop.amount)
    p.text(sum === null ? stop.count : `${stop.count} · ${sum}`, {
      x,
      maxWidth: width,
      y: stop.stacked ? date.bottom + p.cqb(0.3) : factsY,
      align: stop.stacked ? 'start' : 'end',
      size: 'note',
      weight: 700,
      lineHeight: 1.2,
      maxLines: 1,
    })
  })

  const extra = more(travel)
  if (extra) p.tag(extra, { x, y: top + rowHeight * list.length + p.cqb(0.4) })
  p.footer()
}
