import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { HEADING, rows } from './copy'
import { BAR_FLOOR, BAR_PAD, GAP, HEADING_TOP, LIST_END, LIST_TOP, TRACK, barLength, place, sizes } from './layout'

export function poster(p: Poster, data: WrappedData): void {
  const list = rows(data)
  const { ctx } = p
  p.background()
  p.livery('rail')
  p.fitted([HEADING], { y: p.cqb(HEADING_TOP), width: p.cqi(LIST_END) - p.gutter })

  const rowHeight = p.cqb(sizes(list.length).rest)
  const inset = p.cqb(0.35)
  const trackX = p.cqi(18)
  const track = p.cqi(TRACK)
  const pad = p.cqi(BAR_PAD)
  const gap = p.cqi(GAP)
  const note = p.size('note')
  const stickerHeight = note * 1.6
  const stackGap = p.cqb(0.3)
  const eraWidth = (text: string) => {
    ctx.font = `700 ${note}px ${p.family('body')}`
    return ctx.measureText(text).width
  }

  list.forEach((row, index) => {
    const top = p.cqb(LIST_TOP) + index * rowHeight
    const middle = top + rowHeight / 2
    const textY = middle - note * 0.55
    const era = (x: number, y: number, maxWidth: number, color: string) => p.text(row.era, { x, y, maxWidth, size: 'note', weight: 700, color, maxLines: 1 })
    p.text(row.short, { y: textY, size: 'note', font: 'mono', weight: 700, maxLines: 1 })
    if (!row.hasPurchases) {
      era(trackX, textY, track, '--color-muted')
      return
    }

    ctx.font = eraFont
    const eraWidth = ctx.measureText(row.era).width
    // Measured off-canvas, as the story measures its hidden ruler.
    const pinWidth = row.sticker ? p.sticker(row.sticker, { x: -9999, y: -9999, size: 'note' }).width : null
    const bar = barLength(row.share, track, p.cqi(BAR_FLOOR))
    const placement = place({ bar, era: eraWidth, sticker: pinWidth, track, pad, gap })
    const ink = row.peak ? '--color-on-accent' : '--color-on-surface'

    ctx.fillStyle = p.color(row.peak ? '--color-accent' : '--color-surface')
    ctx.beginPath()
    ctx.roundRect(trackX, rowTop + inset, spot.bar, rowHeight - 2 * inset, p.cqi(1.4))
    ctx.fill()

    const pinInside = placement.sticker === 'in' && pinWidth !== null
    const after = trackX + bar + gap
    if (placement.era === 'in') {
      era(trackX + pad, textY, bar - 2 * pad - (pinInside ? pinWidth + gap : 0), ink)
    } else if (placement.sticker === 'stack') {
      era(after, middle - (note * 1.12 + stickerHeight) / 2, track - bar - gap, '--color-fg')
    } else {
      era(after, textY, track - bar - gap - (pinWidth === null ? 0 : pinWidth + gap), '--color-fg')
    }

    if (!row.sticker || pinWidth === null) return
    const centred = middle - stickerHeight / 2
    if (pinInside) p.sticker(row.sticker, { x: trackX + bar - pad - pinWidth, y: centred, size: 'note', tone: 'ground' })
    else if (placement.sticker === 'stack') p.sticker(row.sticker, { x: after, y: middle - (note * 1.12 + stickerHeight) / 2 + note * 1.12, size: 'note' })
    else p.sticker(row.sticker, { x: placement.era === 'in' ? after : Math.min(after + eraWidth + gap, trackX + track - pinWidth), y: centred, size: 'note' })
  })
  p.footer()
}
