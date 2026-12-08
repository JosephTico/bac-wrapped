import { SITE_HOST } from '../../site'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { categories, FOOT, HEADINGS, merchants, route, stats, titleLines } from './copy'

const INK = '--vinyl-ink'
const OFF = -99999

/** The ticket alone, level, x 6–94 and y 8–90. Its foot carries the credit, so there is no footer band. */
export function poster(poster: Poster, data: WrappedData): void {
  const { ctx } = poster
  const box = { x: poster.gutter, y: poster.cqb(8), width: poster.cqi(88), height: poster.cqb(82) }
  const pad = poster.cqi(5)
  const inner = { x: box.x + pad, width: box.width - 2 * pad }
  const note = poster.size('note')
  const [first, second] = [box.y + box.height * 0.22, box.y + box.height * 0.84]
  poster.background()
  poster.livery('rail')
  poster.placard(box, 'cream')

  // Perforations: round holes that show the board.
  ctx.fillStyle = poster.color('--color-bg')
  const [radius, pitch] = [poster.cqi(0.8), poster.cqi(3.2)]
  for (const y of [first, second]) {
    for (let x = box.x + pitch / 2; x < box.x + box.width; x += pitch) {
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const head = { ...inner, size: 'figure', color: INK } as const
  const headHeight = poster.fitted([route(data)], { ...head, x: OFF, y: 0 }).bottom
  poster.fitted([route(data)], { ...head, y: box.y + (first - box.y - headHeight) / 2 })

  // The body's sections, measured first so they can spread over it evenly.
  const title = { ...inner, size: 'title', color: INK } as const
  const names = merchants(data)
  const groups = categories(data)
  const figures = stats(data)
  const step = note * 1.5
  const column = (inner.width - poster.cqi(4)) / 2
  // A figure's capitals, then its unit.
  const rowHeight = poster.size('title') * 0.74 + note * 1.6
  const rowGap = poster.cqi(3)
  const rows = Math.ceil(figures.length / 2)
  const sections: { height: number; draw(y: number): void }[] = [
    {
      height: poster.fitted(titleLines(data), { ...title, x: OFF, y: 0 }).bottom,
      draw: (y) => void poster.fitted(titleLines(data), { ...title, y }),
    },
  ]
  if (names.length > 0 || groups.length > 0) {
    sections.push({
      height: note * 1.9 + Math.max(names.length, groups.length) * step,
      draw(y) {
        const entry = { size: 'note', weight: 700, color: INK, maxLines: 1 } as const
        const list = (heading: string, x: number, entries: { name: string; end?: string }[]) => {
          poster.tag(heading, { x, y, maxWidth: column, color: INK })
          entries.forEach(({ name, end }, index) => {
            const top = y + note * 1.9 + index * step
            poster.text(String(index + 1), { ...entry, x, y: top, font: 'mono', weight: 500, maxWidth: note })
            const endWidth = end ? poster.text(end, { ...entry, x, y: top, maxWidth: column, align: 'end' }).lines.reduce((_, line) => ctx.measureText(line).width, 0) + note * 0.6 : 0
            poster.text(name, { ...entry, x: x + note * 1.2, y: top, maxWidth: column - note * 1.2 - endWidth })
          })
        }
        if (names.length > 0) list(HEADINGS.merchants, inner.x, names.map((name) => ({ name })))
        if (groups.length > 0) list(HEADINGS.categories, names.length > 0 ? inner.x + column + poster.cqi(4) : inner.x, groups.map((group) => ({ name: group.label, end: group.share })))
      },
    })
  }
  if (figures.length > 0) {
    sections.push({
      height: rows * rowHeight + (rows - 1) * rowGap,
      draw(y) {
        figures.forEach((stat, index) => {
          const x = inner.x + (index % 2) * (column + poster.cqi(4))
          const top = y + Math.floor(index / 2) * (rowHeight + rowGap)
          const figure = stat.money ? poster.money(stat.figure) : stat.figure
          const { bottom } = poster.fitted([{ text: figure, max: 75 }], { x, y: top, width: column, size: 'title', weight: 800, color: INK })
          poster.text(stat.unit, { x, y: bottom + note * 0.4, size: 'note', maxWidth: column, color: INK, maxLines: 1 })
        })
      },
    })
  }
  const free = second - first - sections.reduce((sum, section) => sum + section.height, 0)
  let y = first + free / (sections.length + 1)
  for (const section of sections) {
    section.draw(y)
    y += section.height + free / (sections.length + 1)
  }

  const footY = second + (box.y + box.height - second - note) / 2
  // The host keeps its size at the end; the credit takes the room that is left.
  const foot = { y: footY, size: 'note', color: INK, maxLines: 1 } as const
  poster.text(SITE_HOST, { ...foot, x: inner.x, font: 'mono', weight: 500, align: 'end', maxWidth: inner.width })
  const host = ctx.measureText(SITE_HOST).width
  poster.text(FOOT, { ...foot, x: inner.x, weight: 700, maxWidth: inner.width - host - note, minSize: note * 0.7 })
}
