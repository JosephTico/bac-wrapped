import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterName } from '../kit'
import { basis, claim, LAYOUT, rowHeight, rows, single, tag, versus } from './copy'

/** The widths a canvas can ask the font for, from the name's 75% down to 50%. */
const NARROWER: readonly CanvasFontStretch[] = ['condensed', 'extra-condensed', 'ultra-condensed']

export function poster(poster: Poster, data: WrappedData): void {
  const night = data.bigNight
  poster.background()
  poster.livery('arc')
  if (night) {
    const { ctx } = poster
    const ink = poster.color('--color-fg')
    const upper = { x: poster.gutter, width: poster.cqi(LAYOUT.claim.to - 6) }
    poster.fitted(claim(data.coverage.months), { ...upper, y: poster.cqb(LAYOUT.claim.y) })
    // Hidden, the figure's line closes: everything under it moves up by its height.
    const figure = poster.money(formatColones(night.spentCrc))
    const lift = figure === null ? poster.cqb(LAYOUT.tag.y - LAYOUT.figure.y) : 0
    if (figure !== null) poster.fitted([figure], { ...upper, y: poster.cqb(LAYOUT.figure.y), size: 'figure' })
    poster.tag(tag(night), { x: upper.x, maxWidth: upper.width, y: poster.cqb(LAYOUT.tag.y) - lift })
    poster.text(basis(night), { x: upper.x, maxWidth: upper.width, y: poster.cqb(LAYOUT.basis.y) - lift, size: 'body', maxLines: 2 })

    const alone = single(night)
    if (alone) {
      const box = { x: poster.gutter, y: poster.cqb(LAYOUT.single.y) - lift, width: poster.cqi(88), height: poster.cqb(LAYOUT.single.h) }
      posterName(poster, alone, box, ['headline', 'title', 'lead'])
    } else {
      const list = rows(night)
      const tight = list.length >= 5
      const height = poster.cqb(rowHeight(list.length))
      const top = poster.cqb(LAYOUT.stops.y) - lift
      const x = poster.cqi(8)
      const stroke = poster.cqi(0.77)
      ctx.fillStyle = ink
      ctx.beginPath()
      ctx.roundRect(x - stroke / 2, top + height / 2, stroke, height * (list.length - 1), stroke / 2)
      ctx.fill()
      list.forEach((row, index) => {
        const middle = top + height * (index + 0.5)
        ctx.fillStyle = ink
        ctx.beginPath()
        ctx.arc(x, middle, poster.cqi(1.3), 0, Math.PI * 2)
        ctx.fill()

        const size = tight ? 'note' : 'body'
        // With amounts hidden a stop is its name, with the row to itself.
        const amount = poster.money(formatColones(row.crc))
        const end = poster.width - poster.gutter
        let taken = 0
        if (amount !== null) {
          const pill = poster.sticker(amount, { x: -99999, y: 0, size, tone: 'accent' })
          poster.sticker(amount, { x: end - pill.width, y: middle - pill.height / 2, size, tone: 'accent' })
          taken = pill.width + poster.cqi(3)
        }

        // One line, narrowed until it fits, then cut.
        const start = poster.cqi(13)
        const room = end - taken - start
        ctx.save()
        ctx.font = `800 ${poster.size(tight ? 'body' : 'lead')}px ${poster.family('display')}`
        ctx.fillStyle = ink
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        let name = row.name
        if ('fontStretch' in ctx) {
          for (const stretch of NARROWER) {
            ctx.fontStretch = stretch
            if (ctx.measureText(name).width <= room) break
          }
        }
        while (name.length > 1 && ctx.measureText(name).width > room) name = `${name.slice(0, -2).trimEnd()}…`
        ctx.fillText(name, start, middle + poster.size('lead') * 0.06)
        ctx.restore()
      })
    }

    const usual = versus(night)
    const band = { y: poster.cqb(LAYOUT.versus.y) - lift, height: poster.cqb(LAYOUT.versus.h) }
    const lead = poster.size('lead')
    let lineX = poster.gutter
    if (usual.times) {
      // The multiple: a pill 9cqb tall, Anybody 900 at 75% width.
      const height = poster.cqb(9)
      const size = Math.min(poster.cqb(5), poster.cqi(10.5))
      const y = band.y + (band.height - height) / 2
      ctx.save()
      ctx.font = `900 ${size}px ${poster.family('display')}`
      if ('fontStretch' in ctx) ctx.fontStretch = 'condensed'
      const width = Math.min(poster.cqi(26), ctx.measureText(usual.times).width + poster.cqi(6))
      ctx.fillStyle = poster.color('--color-accent')
      ctx.beginPath()
      ctx.roundRect(poster.gutter, y, width, height, height / 2)
      ctx.fill()
      ctx.fillStyle = poster.color('--color-on-accent')
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(usual.times, poster.gutter + width / 2, y + height / 2 + size * 0.06)
      ctx.restore()
      lineX = poster.cqi(34)
    }
    // Two lines at most, centred on the band.
    const maxWidth = poster.width - poster.gutter - lineX
    const measured = poster.text(usual.line, { x: lineX, y: -99999, maxWidth, weight: 700, maxLines: 2 })
    poster.text(usual.line, { x: lineX, y: band.y + (band.height - measured.lines.length * lead * 1.12) / 2, maxWidth, weight: 700, maxLines: 2 })
  }
  poster.footer()
}
