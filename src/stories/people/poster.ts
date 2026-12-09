import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Box, Poster, PosterOptions } from '../../share/poster'
import { COLLECTION_BASIS, COLLECTION_WORDS, collectionTag, layout, memos, nameBlock, runners, SENDERS_LINE, sinpeCount, transfers, type Collection } from './copy'

const OFF = -99999

/** Other people stay hidden unless `Mostrar nombres` is on: names become dots and the memos are left out. */
export function poster(poster: Poster, data: WrappedData, options: PosterOptions): void {
  const { people } = data
  if (!people) return
  const place = layout(people)
  poster.background()
  // As in the story's stylesheet: the sky board rests on the sweep, so no band is sky.
  poster.livery('sweep', { stripes: { b: '--vinyl-cream' } })
  if (place.senders) drawSenders(poster, people, place.senders)
  if (people.collection && place.collection) drawCollection(poster, people.collection, place.collection, options.hideNames)
  poster.footer()
}

type People = NonNullable<WrappedData['people']>

/** Width of a figure in Anybody 800 at 75% width, as `fitted` will draw it with `max: 75`. */
function figureWidth(poster: Poster, text: string, limit: number): number {
  const { ctx } = poster
  ctx.save()
  ctx.font = `800 ${poster.size('title')}px ${poster.family('display')}`
  // Without a width axis on the canvas, `fitted` narrows the line by scaling it.
  let narrow = 0.75
  if ('fontStretch' in ctx) {
    ctx.fontStretch = 'condensed'
    narrow = 1
  }
  const width = ctx.measureText(text).width * narrow
  ctx.restore()
  return Math.min(limit, width)
}

function tagWidth(poster: Poster, text: string): number {
  const note = poster.size('note')
  poster.ctx.font = `500 ${note}px ${poster.family('mono')}`
  return poster.ctx.measureText(text).width + text.length * note * 0.04
}

/** Board 1, laid out as in the story: line at the top, runners-up on the foot, the name in the room between. */
function drawSenders(poster: Poster, people: People, place: { y: number; h: number; runners: number }): void {
  const [top] = people.senders
  if (!top) return
  const { ctx } = poster
  const pad = poster.cqi(4)
  const gap = poster.cqb(1.2)
  const note = poster.size('note')
  const box = { x: poster.gutter, y: poster.cqb(place.y), width: poster.cqi(88), height: poster.cqb(place.h) }
  const { ink } = poster.placard(box)
  const inner = { x: box.x + pad, width: box.width - 2 * pad, color: ink }
  const line = poster.text(SENDERS_LINE, { x: inner.x, y: box.y + pad, size: 'body', weight: 700, color: ink, maxWidth: inner.width, maxLines: 1 })

  const rows = runners(people, place.runners)
  const row = poster.cqb(3.5)
  const rowsTop = box.y + box.height - pad - rows.length * row

  // The tag stands beside the amount when both fit, and under it when they do not: it is never cut. With amounts hidden it stands alone on the foot.
  const amount = poster.money(formatColones(top.total.totalCrc))
  const tag = transfers(top)
  let figureTop = rowsTop - gap - note * 1.2
  if (amount === null) {
    poster.tag(tag, { x: inner.x, y: figureTop, maxWidth: inner.width, color: ink })
  } else {
    const amountWidth = figureWidth(poster, amount, inner.width)
    const beside = amountWidth + poster.cqi(2.4) + tagWidth(poster, tag) <= inner.width
    const figure = [{ text: amount, max: 75 }]
    const cap = poster.fitted(figure, { x: OFF, y: 0, width: amountWidth, size: 'title', weight: 800 }).bottom
    figureTop = rowsTop - gap - cap - (beside ? 0 : poster.cqb(0.6) + note * 1.2)
    poster.fitted(figure, { ...inner, y: figureTop, width: amountWidth, size: 'title', weight: 800 })
    if (beside) poster.tag(tag, { x: inner.x + amountWidth + poster.cqi(2.4), y: figureTop + cap - note, maxWidth: inner.width - amountWidth - poster.cqi(2.4), color: ink })
    else poster.tag(tag, { x: inner.x, y: figureTop + cap + poster.cqb(0.6), maxWidth: inner.width, color: ink })
  }

  // The name, centred in the room between the line and the figure.
  const slot = { y: line.bottom + gap, height: figureTop - gap - (line.bottom + gap) }
  const name = nameBlock(top.name)
  const lines = name.lines.map((text) => poster.name(text))
  const nameHeight = poster.fitted(lines, { ...inner, x: OFF, y: 0, size: name.size }).bottom
  poster.fitted(lines, { ...inner, y: slot.y + Math.max(0, slot.height - nameHeight) / 2, size: name.size })

  // Hairline, then the runners-up: one line each, the name cut as the kit cuts names.
  if (rows.length > 0) {
    ctx.fillStyle = poster.color(`color-mix(in oklch, var(${ink}) 30%, transparent)`)
    ctx.fillRect(inner.x, rowsTop, inner.width, 2)
  }
  rows.forEach((runner, index) => {
    const style = { y: rowsTop + index * row + (row - note) / 2, size: 'note', color: ink, maxLines: 1 } as const
    poster.text(String(runner.rank), { ...style, x: inner.x, font: 'mono', weight: 500, maxWidth: note })
    // With amounts hidden a runner-up is a rank and a name, and the name has the row.
    const end = poster.money(runner.amount)
    let taken = 0
    if (end !== null) {
      poster.text(end, { ...style, x: inner.x, font: 'mono', weight: 500, align: 'end', maxWidth: inner.width })
      taken = ctx.measureText(end).width + poster.cqi(2)
    }
    poster.text(poster.name(runner.name), { ...style, x: inner.x + note * 1.4, weight: 700, maxWidth: inner.width - note * 1.4 - taken })
  })
}

/**
 * A memo chip: one line when the memo fits `maxWidth`, two lines in a taller
 * chip when it does not. Measures only when `draw` is false. Returns its box.
 */
function chip(poster: Poster, text: string, x: number, y: number, maxWidth: number, draw: boolean): Box {
  const single = poster.sticker(text, { x: OFF, y: OFF, size: 'note', tone: 'ink' })
  if (single.width <= maxWidth) {
    if (draw) poster.sticker(text, { x, y, size: 'note', tone: 'ink' })
    return { x, y, width: single.width, height: single.height }
  }
  const size = poster.size('note')
  const style = { size: 'note', font: 'display', weight: 800, lineHeight: 1.1, maxWidth: maxWidth - size * 1.4, maxLines: 2, minSize: size } as const
  const lines = poster.text(text, { ...style, x: OFF, y: OFF }).lines.length
  const height = lines * size * 1.1 + size * 0.5
  if (draw) {
    poster.ctx.fillStyle = poster.color('--vinyl-ink')
    poster.ctx.beginPath()
    poster.ctx.roundRect(x, y, maxWidth, height, size * 1.3)
    poster.ctx.fill()
    poster.text(text, { ...style, x: x + size * 0.7, y: y + size * 0.28, color: '--vinyl-fluor' })
  }
  return { x, y, width: maxWidth, height }
}

/** Lays the chips out in rows from `y`, wrapping at `width`; returns where the last row ends. */
function chips(poster: Poster, texts: string[], x: number, y: number, width: number, draw: boolean): number {
  const gap = poster.cqi(1.2)
  let left = x
  let top = y
  let rowHeight = 0
  for (const text of texts) {
    let box = chip(poster, text, left, top, width, false)
    if (left > x && left + box.width > x + width) {
      left = x
      top += rowHeight + gap
      rowHeight = 0
      box = chip(poster, text, left, top, width, false)
    }
    if (draw) chip(poster, text, left, top, width, true)
    left += box.width + gap
    rowHeight = Math.max(rowHeight, box.height)
  }
  return top + rowHeight
}

/** Board 2, a flow: words, date, sentence, chips, figures. As tall as what it holds, up to its room. */
function drawCollection(poster: Poster, collection: Collection, place: { y: number; max: number; to: number }, hideNames: boolean): void {
  const { ctx } = poster
  const [padX, padY, gap] = [poster.cqi(4), poster.cqi(3), poster.cqb(1)]
  const note = poster.size('note')
  const x = poster.gutter + padX
  const width = poster.cqi(place.to - 6) - 2 * padX
  const count = sinpeCount(collection.count)
  // With amounts hidden the foot is the count alone.
  const total = poster.money(formatColones(collection.totalCrc))
  const [countWidth, totalWidth] = [figureWidth(poster, count, width), total === null ? 0 : figureWidth(poster, total, width)]
  const beside = total === null || countWidth + poster.cqi(3) + totalWidth <= width
  const foot = { size: 'title', weight: 800 } as const
  const cap = poster.fitted([{ text: count, max: 75 }], { ...foot, x: OFF, y: 0, width: countWidth }).bottom
  const wordsHeight = poster.fitted([COLLECTION_WORDS], { x: OFF, y: 0, width }).bottom
  const head = wordsHeight + gap + note * 1.2 + gap + note * 1.12
  const footHeight = beside ? cap : 2 * cap + poster.cqb(0.6)

  // What other people typed is theirs: left out unless names are shown. Chips that do not fit the card's room are dropped whole.
  let typed = hideNames ? [] : memos(collection).filter((memo) => poster.prose(memo) !== null)
  const chipsHeight = () => (typed.length > 0 ? gap + chips(poster, typed, x, 0, width, false) : 0)
  while (typed.length > 0 && 2 * padY + head + chipsHeight() + gap + footHeight > poster.cqb(place.max)) typed = typed.slice(0, -1)
  const box = { x: poster.gutter, y: poster.cqb(place.y), width: width + 2 * padX, height: 2 * padY + head + chipsHeight() + gap + footHeight }

  // Tilted about its centre, as it rests in the story.
  ctx.save()
  ctx.translate(box.x + box.width / 2, box.y + box.height / 2)
  ctx.rotate((-1.5 * Math.PI) / 180)
  ctx.translate(-(box.x + box.width / 2), -(box.y + box.height / 2))
  const { ink } = poster.placard(box, 'sky')
  let y = box.y + padY
  poster.fitted([COLLECTION_WORDS], { x, y, width, color: ink })
  y += wordsHeight + gap
  poster.tag(collectionTag(collection), { x, y, maxWidth: width, color: ink })
  y += note * 1.2 + gap
  poster.text(COLLECTION_BASIS, { x, y, maxWidth: width, size: 'note', color: ink, maxLines: 1, minSize: note * 0.8 })
  y += note * 1.12 + gap
  if (typed.length > 0) y = chips(poster, typed, x, y, width, true) + gap
  poster.fitted([{ text: count, max: 75 }], { ...foot, x, y, width: countWidth, color: ink })
  // The amount ends at the card's end edge, or stands under the count when the two do not fit one line.
  if (total !== null) poster.fitted([{ text: total, max: 75 }], { ...foot, x: beside ? x + width - totalWidth : x, y: beside ? y : y + cap + poster.cqb(0.6), width: totalWidth, color: ink })
  ctx.restore()
}
