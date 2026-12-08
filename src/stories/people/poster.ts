import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster, PosterOptions } from '../../share/poster'
import { COLLECTION_BASIS, COLLECTION_WORDS, collectionTag, layout, MEMO_LENGTH, memos, nameLines, runners, SENDERS_LINE, sinpeCount, transfers } from './copy'

const OFF = -99999

/** Other people stay hidden unless `Mostrar nombres` is on: names become dots and the memos are left out. */
export function poster(poster: Poster, data: WrappedData, options: PosterOptions): void {
  const { people } = data
  if (!people) return
  const { ctx } = poster
  const place = layout(people)
  const pad = poster.cqi(4)
  const note = poster.size('note')
  poster.background()
  poster.livery('sweep')

  const [top] = people.senders
  if (top && place.senders) {
    const box = { x: poster.gutter, y: poster.cqb(place.senders.y), width: poster.cqi(88), height: poster.cqb(place.senders.h) }
    const { ink } = poster.placard(box)
    const inner = { x: box.x + pad, width: box.width - 2 * pad, color: ink }
    const line = poster.text(SENDERS_LINE, { x: inner.x, y: box.y + pad, size: 'body', weight: 700, color: ink, maxWidth: inner.width, maxLines: 1 })
    // The name, centred in its slot.
    const slot = { y: line.bottom + poster.cqb(1.2), height: poster.cqb(place.senders.slot) }
    const name = nameLines(top.name).map((text) => poster.name(text))
    const nameHeight = poster.fitted(name, { ...inner, x: OFF, y: 0 }).bottom
    poster.fitted(name, { ...inner, y: slot.y + (slot.height - nameHeight) / 2 })
    // Amount and tag on one baseline.
    const amount = poster.money(formatColones(top.total.totalCrc))
    const figureY = slot.y + slot.height + poster.cqb(1.2)
    const size = poster.size('title')
    ctx.font = `800 ${size}px ${poster.family('display')}`
    const amountWidth = Math.min(inner.width * 0.6, ctx.measureText(amount).width * 0.8)
    const figure = poster.fitted([{ text: amount, max: 75 }], { ...inner, y: figureY, width: amountWidth, size: 'title', weight: 800 })
    poster.tag(transfers(top), { x: inner.x + amountWidth + poster.cqi(2.4), y: figure.bottom - note, maxWidth: inner.width - amountWidth - poster.cqi(2.4), color: ink })
    // Hairline, then the runners-up.
    let y = figure.bottom + poster.cqb(1.6)
    ctx.fillStyle = poster.color(`color-mix(in oklch, var(${ink}) 30%, transparent)`)
    ctx.fillRect(inner.x, y, inner.width, 2)
    const row = poster.cqb(3.5)
    for (const runner of runners(people, place.senders.runners)) {
      const textY = y + (row - note) / 2
      const style = { y: textY, size: 'note', color: ink, maxLines: 1 } as const
      poster.text(String(runner.rank), { ...style, x: inner.x, font: 'mono', weight: 500, maxWidth: note })
      const end = poster.money(runner.amount)
      poster.text(end, { ...style, x: inner.x, font: 'mono', weight: 500, align: 'end', maxWidth: inner.width })
      const endWidth = ctx.measureText(end).width
      poster.text(poster.name(runner.name), { ...style, x: inner.x + note * 1.4, weight: 700, maxWidth: inner.width - note * 1.4 - endWidth - poster.cqi(2) })
      y += row
    }
  }

  const { collection } = people
  if (collection && place.collection) {
    const box = { x: poster.gutter, y: poster.cqb(place.collection.y), width: poster.cqi(place.collection.to - 6), height: poster.cqb(place.collection.h) }
    // Tilted about its centre, as it rests in the story.
    ctx.save()
    ctx.translate(box.x + box.width / 2, box.y + box.height / 2)
    ctx.rotate((-1.5 * Math.PI) / 180)
    ctx.translate(-(box.x + box.width / 2), -(box.y + box.height / 2))
    const { ink } = poster.placard(box, 'sky')
    const inner = { x: box.x + pad, width: box.width - 2 * pad, color: ink }
    const words = poster.fitted([COLLECTION_WORDS], { ...inner, y: box.y + poster.cqi(3) })
    const day = poster.tag(collectionTag(collection), { x: inner.x, y: words.bottom + poster.cqb(1), maxWidth: inner.width, color: ink })
    const date = poster.text(COLLECTION_BASIS, { x: inner.x, y: day.bottom + poster.cqi(0.6), maxWidth: inner.width, size: 'note', color: ink, maxLines: 1 })
    // What other people typed is theirs: left out unless names are shown.
    if (!options.hideNames) {
      let x = inner.x
      let y = date.bottom + poster.cqb(1.2)
      let rows = 1
      for (const memo of memos(collection)) {
        const text = memo.length > MEMO_LENGTH ? `${memo.slice(0, MEMO_LENGTH).trimEnd()}…` : memo
        const measured = poster.sticker(text, { x: OFF, y: OFF, size: 'note', tone: 'ink' })
        if (x > inner.x && x + measured.width > inner.x + inner.width) {
          if (++rows > 2) break
          x = inner.x
          y += measured.height + poster.cqi(1.2)
        }
        poster.sticker(text, { x, y, size: 'note', tone: 'ink' })
        x += measured.width + poster.cqi(1.2)
      }
    }
    const foot = { size: 'title', weight: 800, color: ink } as const
    const count = [{ text: sinpeCount(collection.count), max: 75 }]
    const total = [{ text: poster.money(formatColones(collection.totalCrc)), max: 75 }]
    const half = inner.width * 0.48
    const height = poster.fitted(count, { ...foot, x: OFF, y: 0, width: half }).bottom
    const footY = box.y + box.height - poster.cqi(3) - height
    poster.fitted(count, { ...foot, x: inner.x, y: footY, width: half })
    // The amount ends at the board's end edge: measured, then drawn from where it starts.
    ctx.font = `800 ${poster.size('title')}px ${poster.family('display')}`
    const totalWidth = Math.min(half, ctx.measureText(total[0].text).width * 0.8)
    poster.fitted(total, { ...foot, x: inner.x + inner.width - totalWidth, y: footY, width: totalWidth })
    ctx.restore()
  }
  poster.footer()
}
