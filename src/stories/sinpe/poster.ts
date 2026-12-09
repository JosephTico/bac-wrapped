import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Box, Poster, PosterOptions } from '../../share/poster'
import { BOARDS, cash, counters, END, favourite, memoTag, POSTER_MEMOS, UNIT, type Memo, type SinpeCounter } from './copy'

/** Far outside the canvas: where a block is drawn only to be measured. */
const OFF = -99999

export function poster(poster: Poster, data: WrappedData, options: PosterOptions): void {
  const { sinpe } = data
  if (!sinpe) return
  const end = poster.cqi(END)
  // A memo is what a person typed: one that names a sum goes with the amounts.
  const memos = options.hideDescriptions ? [] : sinpe.memos.filter((memo) => poster.prose(memo.detail) !== null).slice(0, POSTER_MEMOS)
  // Without memos the counters and the lines move to the middle of the frame.
  const top = memos.length > 0 ? 14 : 32
  const linesY = memos.length > 0 ? 74.5 : 56

  poster.background()
  poster.livery('rail')
  counters(sinpe).forEach((counter, index) => drawCounter(poster, counter, index, top))

  // As settled in the story: the most memorable memo at the foot, the others above it while they fit the area.
  let bottom = poster.cqb(71)
  for (const memo of memos) {
    const memoTop = drawMemo(poster, memo, bottom, end, poster.cqb(top + 22))
    if (memoTop === null) break
    bottom = memoTop - poster.cqb(2.6)
  }

  // The favourite amount is a sum inside a sentence: hidden, the sentence goes.
  const line = favourite(sinpe)
  const sum = line ? poster.money(line[1]) : null
  const lines = [line && sum !== null ? line[0] + sum + line[2] : null, cash(sinpe)].filter((text): text is string => text !== null)
  let y = poster.cqb(linesY)
  for (const text of lines) y = poster.text(text, { y, size: 'body', maxWidth: end - poster.gutter }).bottom + poster.cqb(1.7)
  poster.footer()
}

function drawCounter(poster: Poster, counter: SinpeCounter, index: number, top: number): void {
  const pad = poster.cqi(3)
  const box = { x: poster.cqi(BOARDS[index].x), y: poster.cqb(top), width: poster.cqi(BOARDS[index].to - BOARDS[index].x), height: poster.cqb(17) }
  const received = counter.side === 'received'
  let ink = '--vinyl-ink'
  if (received) {
    poster.ctx.fillStyle = poster.color('--vinyl-mint')
    poster.ctx.beginPath()
    poster.ctx.roundRect(box.x, box.y, box.width, box.height, poster.cqi(3.2))
    poster.ctx.fill()
  } else {
    ink = poster.placard(box).ink
  }
  const word = poster.fitted([counter.word], { x: box.x + pad, y: box.y + pad, width: box.width - 2 * pad, size: 'lead', color: ink })
  const unit = { x: box.x + pad, width: box.width - 2 * pad, size: 'title', color: ink } as const
  const unitHeight = poster.fitted([UNIT], { ...unit, x: OFF, y: 0 }).bottom
  const unitY = box.y + box.height - pad - unitHeight
  poster.fitted([UNIT], { ...unit, y: unitY })
  const cells = { x: box.x + pad, y: word.bottom + poster.cqb(0.6), width: box.width - 2 * pad, height: unitY - word.bottom - poster.cqb(1.2) }
  poster.counter(counter.count, cells, ink)
  const amount = poster.money(counter.amount)
  if (amount !== null) poster.tag(amount, { x: box.x, y: box.y + box.height + poster.cqb(1.5), maxWidth: box.width })
}

/** Draws one memo board with its foot at `bottom` and returns its top, or null when it would rise above `limit`. */
function drawMemo(poster: Poster, memo: Memo, bottom: number, end: number, limit: number): number | null {
  const { ctx } = poster
  const [padX, padY] = [poster.cqi(4), poster.cqi(3)]
  const size = poster.size('lead')
  const note = poster.size('note')
  const style = { maxWidth: poster.cqi(74) - 2 * padX, weight: 700, maxLines: 2, minSize: size } as const
  const tag = memoTag(memo)

  const draft = poster.text(memo.detail, { ...style, x: OFF, y: OFF })
  const textWidth = Math.max(...draft.lines.map((line) => ctx.measureText(line).width))
  poster.tag(tag, { x: OFF, y: OFF, maxWidth: style.maxWidth })
  const tagWidth = Math.min(style.maxWidth, ctx.measureText(tag).width)
  const textHeight = draft.lines.length * size * 1.12
  const gap = poster.cqb(0.8)

  const width = Math.max(textWidth, tagWidth) + 2 * padX
  const height = 2 * padY + textHeight + gap + note * 1.2
  const box: Box = { x: memo.direction === 'out' ? end - width : poster.gutter, y: bottom - height, width, height }
  // With amounts hidden a memo carries no sticker, and needs no room for one.
  const amount = poster.money(formatColones(memo.amount))
  const sticker = amount === null ? null : poster.sticker(amount, { x: OFF, y: OFF, size: 'note', tone: 'accent' })
  if (box.y - (sticker ? sticker.height * 0.6 : 0) < limit) return null
  ctx.fillStyle = poster.color(memo.direction === 'out' ? '--vinyl-cream' : '--vinyl-mint')
  ctx.beginPath()
  ctx.roundRect(box.x, box.y, box.width, box.height, poster.cqi(3.2))
  ctx.fill()
  poster.text(memo.detail, { ...style, x: box.x + padX, y: box.y + padY, color: '--vinyl-ink' })
  poster.tag(tag, { x: box.x + padX, y: box.y + padY + textHeight + gap, maxWidth: style.maxWidth, color: '--vinyl-ink' })

  if (amount !== null && sticker) poster.sticker(amount, { x: box.x + box.width - poster.cqi(3) - sticker.width, y: box.y - sticker.height * 0.6, size: 'note', tone: 'accent' })
  return box.y
}
