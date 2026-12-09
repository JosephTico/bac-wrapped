import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterLineShift, posterTracked } from '../kit'
import { HEADING, rows } from './copy'
import { BAR_FLOOR, BAR_PAD, BAR_RADIUS, GAP, HEADING_TOP, LEADING, LIST_END, LIST_TOP, PIN_HEIGHT, ROW_PAD, STACK_GAP, TRACK, barLength, blockHeight, eraFits, place, rowHeights } from './layout'

/** The sticker's tone: the page's ink beside a bar, the page's colour inside one. */
const PIN_TONE = { in: 'ground', out: 'ink-on-board' } as const

export function poster(p: Poster, data: WrappedData): void {
  const list = rows(data)
  const { ctx } = p
  p.background()
  p.livery('rail')
  p.fitted([HEADING], { y: p.cqb(HEADING_TOP), width: p.cqi(LIST_END) - p.gutter })

  const inset = p.cqb(ROW_PAD)
  const trackX = p.cqi(18)
  const track = p.cqi(TRACK)
  const pad = p.cqi(BAR_PAD)
  const gap = p.cqi(GAP)
  const note = p.size('note')
  const lineHeight = note * LEADING
  const pinHeight = note * PIN_HEIGHT
  // A line is placed by the top of its line box, as the story's rows place theirs.
  const shift = { body: posterLineShift(p, 'body', 700, note, LEADING), mono: posterLineShift(p, 'mono', 700, note, LEADING) }
  const eraWidth = (text: string) => {
    ctx.font = `700 ${note}px ${p.family('body')}`
    return ctx.measureText(text).width
  }
  const pin = (text: string, x: number, y: number, side: 'in' | 'out') => p.sticker(text, { x, y, size: 'note', height: PIN_HEIGHT, tone: PIN_TONE[side] })

  // Placed first: a row whose era takes two lines over its sticker is taller, and the others share the rest.
  const placed = list.map((row) => {
    if (!row.hasPurchases) return null
    const words = row.era.split(' ')
    // Measured off-canvas, as the story measures its hidden rulers.
    const pinWidth = row.sticker ? pin(row.sticker, -9999, -9999, 'out').width : null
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
    posterTracked(p, note, () => p.text(row.short, { y: middle - lineHeight / 2 + shift.mono, size: 'note', font: 'mono', weight: 700, maxLines: 1 }))
    if (!spot) {
      p.text(row.era, { x: trackX, y: middle - lineHeight / 2 + shift.body, maxWidth: track, size: 'note', weight: 700, color: '--color-muted', maxLines: 1 })
      return
    }

    ctx.fillStyle = p.color(row.peak ? '--color-accent' : '--color-surface')
    ctx.beginPath()
    ctx.roundRect(trackX, rowTop + inset, spot.bar, rowHeight - 2 * inset, p.cqi(BAR_RADIUS))
    ctx.fill()

    // The two places text can go: inside the bar, and after it.
    const box = { in: { x: trackX + pad, width: spot.bar - 2 * pad }, out: { x: trackX + spot.bar + gap, width: track - spot.bar - gap } }
    const eraBox = box[spot.era]
    const beside = spot.pin === spot.era && !spot.stack ? (spot.pinWidth ?? 0) + gap : 0
    // The era, and the sticker when it sits under it, are one block centred on the bar.
    const eraHeight = spot.lines.length * lineHeight
    const eraTop = middle - blockHeight(spot.lines.length, spot.stack, note, p.cqb(1)) / 2
    const color = spot.era === 'out' ? '--color-fg' : row.peak ? '--color-on-accent' : '--color-on-surface'
    spot.lines.forEach((line, n) => {
      p.text(line, { x: eraBox.x, y: eraTop + n * lineHeight + shift.body, maxWidth: eraBox.width - beside, size: 'note', weight: 700, lineHeight: LEADING, color, maxLines: 1 })
    })

    if (!row.sticker || spot.pin === null || spot.pinWidth === null) return
    const pinBox = box[spot.pin]
    const end = pinBox.x + pinBox.width - spot.pinWidth
    // Under the era; at the bar's end; or right after an era that sits after the bar.
    const x = spot.stack ? pinBox.x : spot.pin === 'in' ? end : spot.era === 'out' ? Math.min(pinBox.x + Math.max(...spot.lines.map(eraWidth)) + gap, end) : pinBox.x
    pin(row.sticker, x, spot.stack ? eraTop + eraHeight + p.cqb(STACK_GAP) : middle - pinHeight / 2, spot.pin)
  })
  p.footer()
}
