import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { HEADING, rows } from './copy'
import { BAR_FLOOR, BAR_PAD, GAP, HEADING_TOP, LIST_END, LIST_TOP, TRACK, barLength, eraFits, place, rowHeights } from './layout'

export function poster(p: Poster, data: WrappedData): void {
  const list = rows(data)
  const { ctx } = p
  p.background()
  p.livery('rail')
  p.fitted([HEADING], { y: p.cqb(HEADING_TOP), width: p.cqi(LIST_END) - p.gutter })

  const inset = p.cqb(0.35)
  const trackX = p.cqi(18)
  const track = p.cqi(TRACK)
  const pad = p.cqi(BAR_PAD)
  const gap = p.cqi(GAP)
  const note = p.size('note')
  const lineHeight = note * 1.12
  const stickerHeight = note * 1.6
  const stackGap = p.cqb(0.3)
  const eraWidth = (text: string) => {
    ctx.font = `700 ${note}px ${p.family('body')}`
    return ctx.measureText(text).width
  }

  // Placed first: a row whose era takes two lines over its sticker is taller, and the others share the rest.
  const placed = list.map((row) => {
    if (!row.hasPurchases) return null
    const words = row.era.split(' ')
    // Measured off-canvas, as the story measures its hidden rulers.
    const pinWidth = row.sticker ? p.sticker(row.sticker, { x: -9999, y: -9999, size: 'note' }).width : null
    const bar = barLength(row.share, track, p.cqi(BAR_FLOOR))
    return { bar, pinWidth, ...place({ bar, era: eraFits(words, words.map(eraWidth), eraWidth(' ')), sticker: pinWidth, track, pad, gap }) }
  })
  const heights = rowHeights(list.length, placed.filter((spot) => spot?.tall).length, p.cqi(1), p.cqb(1))

  let top = p.cqb(LIST_TOP)
  list.forEach((row, index) => {
    const spot = placed[index]
    const rowTop = top
    const rowHeight = spot?.tall ? heights.tall : heights.rest
    const middle = rowTop + rowHeight / 2
    top += rowHeight
    p.text(row.short, { y: middle - note * 0.55, size: 'note', font: 'mono', weight: 700, maxLines: 1 })
    if (!spot) {
      p.text(row.era, { x: trackX, y: middle - note * 0.55, maxWidth: track, size: 'note', weight: 700, color: '--color-muted', maxLines: 1 })
      return
    }

    ctx.fillStyle = p.color(row.peak ? '--color-accent' : '--color-surface')
    ctx.beginPath()
    ctx.roundRect(trackX, rowTop + inset, spot.bar, rowHeight - 2 * inset, p.cqi(1.4))
    ctx.fill()

    // The two places text can go: inside the bar, and after it.
    const box = { in: { x: trackX + pad, width: spot.bar - 2 * pad }, out: { x: trackX + spot.bar + gap, width: track - spot.bar - gap } }
    const eraBox = box[spot.era]
    const beside = spot.pin === spot.era && !spot.stack ? (spot.pinWidth ?? 0) + gap : 0
    const eraHeight = spot.lines.length * lineHeight
    const eraTop = middle - (spot.stack ? eraHeight + stackGap + stickerHeight : eraHeight) / 2
    const color = spot.era === 'out' ? '--color-fg' : row.peak ? '--color-on-accent' : '--color-on-surface'
    spot.lines.forEach((line, n) => {
      p.text(line, { x: eraBox.x, y: eraTop + n * lineHeight, maxWidth: eraBox.width - beside, size: 'note', weight: 700, color, maxLines: 1 })
    })

    if (!row.sticker || spot.pin === null || spot.pinWidth === null) return
    const pinBox = box[spot.pin]
    const end = pinBox.x + pinBox.width - spot.pinWidth
    // Under the era; at the bar's end; or right after an era that sits after the bar.
    const x = spot.stack ? pinBox.x : spot.pin === 'in' ? end : spot.era === 'out' ? Math.min(pinBox.x + Math.max(...spot.lines.map(eraWidth)) + gap, end) : pinBox.x
    p.sticker(row.sticker, { x, y: spot.stack ? eraTop + eraHeight + stackGap : middle - stickerHeight / 2, size: 'note', tone: spot.pin === 'in' ? 'ground' : 'ink-on-board' })
  })
  p.footer()
}
