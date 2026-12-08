import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterName } from '../top-merchant/poster-parts'
import { dateLines, nameSizes, ROUTE, stops, stopY, tag } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const night = data.bigNight
  poster.background()
  poster.livery('speed')
  if (night) {
    const { ctx } = poster
    poster.fitted(dateLines(night), { y: poster.cqb(16) })

    const ink = poster.color('--color-fg')
    const x = poster.cqi(12)
    const names = stops(night)
    ctx.fillStyle = ink
    ctx.beginPath()
    const stroke = poster.cqi(0.77)
    ctx.roundRect(x - stroke / 2, poster.cqb(ROUTE.top), stroke, poster.cqb(ROUTE.bottom - ROUTE.top), stroke / 2)
    ctx.fill()
    const room = Math.min(poster.cqi(14.4), poster.cqb(ROUTE.bottom - ROUTE.top) / Math.max(1, names.length - 1) - poster.cqi(2.5))
    names.forEach((name, index) => {
      const y = poster.cqb(stopY(index, names.length))
      ctx.fillStyle = ink
      ctx.beginPath()
      ctx.arc(x, y, poster.cqi(1.8), 0, Math.PI * 2)
      ctx.fill()
      posterName(poster, name, { x: poster.cqi(20), y: y - room / 2, width: poster.cqi(74), height: room }, nameSizes(names.length), { valign: 'center' })
    })

    const sticker = poster.sticker(poster.money(formatColones(night.spentCrc)), { x: poster.cqi(20), y: poster.cqb(ROUTE.sticker), size: 'lead', tone: 'accent' })
    const left = sticker.x + sticker.width + poster.cqi(3)
    poster.tag(tag(night), { x: left, y: sticker.y + (sticker.height - poster.size('note') * 1.2) / 2, maxWidth: poster.width - poster.gutter - left })
  }
  poster.footer()
}
