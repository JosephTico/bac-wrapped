import { SITE_HOST } from '../../site'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { categories, FOOT, HEADINGS, merchants, route, stats, titleLines } from './copy'
import { TICKET } from './layout'

const INK = '--vinyl-ink'
const OFF = -99999

/**
 * The story's settled frame without the chrome and the buttons: the same
 * ticket, at the same tilt, laid out with the measures of `layout.ts`. Its
 * foot carries the credit, so there is no footer band.
 */
export function poster(poster: Poster, data: WrappedData): void {
  const { ctx } = poster
  const box = { x: poster.cqi(TICKET.x), y: poster.cqb(TICKET.posterY), width: poster.cqi(TICKET.to - TICKET.x), height: poster.cqb(TICKET.h) }
  const pad = poster.cqi(TICKET.pad)
  const hole = poster.cqi(TICKET.hole)
  const inner = { x: box.x + pad, width: box.width - 2 * pad }
  const note = poster.size('note')
  const [first, second] = TICKET.perforations.map((share) => box.y + box.height * share)
  poster.background()
  // As in the story's stylesheet: beside a cream ticket no band is white.
  poster.livery('rail', { stripes: { b: INK } })

  poster.rotated(box, TICKET.tilt, () => {
    poster.placard(box, 'cream')

    // Perforations: a row of round holes that show the board, as the story's dotted rule.
    ctx.fillStyle = poster.color('--color-bg')
    for (const y of [first, second]) {
      for (let x = box.x + hole; x < box.x + box.width - hole / 2; x += hole * 2) {
        ctx.beginPath()
        ctx.arc(x, y + hole / 2, hole / 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const head = { ...inner, size: poster.cqi(TICKET.route), color: INK } as const
    const headHeight = poster.fitted([route(data)], { ...head, x: OFF, y: 0 }).bottom
    poster.fitted([route(data)], { ...head, y: box.y + (first - box.y - headHeight) / 2 })

    // The body's sections, measured first so the room that is left is shared evenly around them.
    const title = { ...inner, size: 'title', color: INK } as const
    const names = merchants(data)
    const groups = categories(data)
    // With amounts hidden the stat that is a sum is left out, and the others close up.
    const figures = stats(data).filter((stat) => !stat.money || poster.money(stat.figure) !== null)
    const columnGap = poster.cqi(TICKET.columnGap)
    const column = (inner.width - columnGap) / 2
    const step = poster.cqi(TICKET.entryStep)
    const headingBlock = poster.cqi(TICKET.headingBlock)
    const statPitch = poster.cqi(TICKET.statRow + TICKET.statGap)
    const rows = Math.ceil(figures.length / 2)
    const sections: { height: number; draw(y: number): void }[] = [
      {
        height: poster.fitted(titleLines(data), { ...title, x: OFF, y: 0 }).bottom,
        draw: (y) => void poster.fitted(titleLines(data), { ...title, y }),
      },
    ]
    if (names.length > 0 || groups.length > 0) {
      sections.push({
        height: headingBlock + Math.max(names.length, groups.length) * step,
        draw(y) {
          const entry = { size: 'note', weight: 700, color: INK, maxLines: 1 } as const
          const heading = poster.cqi(TICKET.heading)
          const gap = poster.cqi(1.6)
          // A list on its own takes the ticket's width; two share it.
          const width = names.length > 0 && groups.length > 0 ? column : inner.width
          const list = (label: string, x: number, entries: { name: string; end?: string }[]) => {
            // A line of the story sits its type in the middle of its line height: 0.1 and 0.25 of the size above it.
            poster.text(label, { x, y: y + heading * 0.1, maxWidth: width, size: heading, font: 'mono', weight: 500, color: INK, maxLines: 1 })
            entries.forEach(({ name, end }, index) => {
              const top = y + headingBlock + index * step + note * 0.25
              poster.text(String(index + 1), { ...entry, x, y: top, font: 'mono', weight: 500, maxWidth: note })
              const rank = ctx.measureText('0').width + gap
              const endWidth = end ? poster.text(end, { ...entry, x, y: top, maxWidth: width, align: 'end' }).lines.reduce((_, line) => ctx.measureText(line).width, 0) + gap : 0
              poster.text(name, { ...entry, x: x + rank, y: top, maxWidth: width - rank - endWidth })
            })
          }
          if (names.length > 0) list(HEADINGS.merchants, inner.x, names.map((name) => ({ name })))
          if (groups.length > 0) list(HEADINGS.categories, names.length > 0 ? inner.x + column + columnGap : inner.x, groups.map((group) => ({ name: group.label, end: group.share })))
        },
      })
    }
    if (figures.length > 0) {
      sections.push({
        height: rows * poster.cqi(TICKET.statRow) + (rows - 1) * poster.cqi(TICKET.statGap),
        draw(y) {
          figures.forEach((stat, index) => {
            const x = inner.x + (index % 2) * (column + columnGap)
            const top = y + Math.floor(index / 2) * statPitch
            const { bottom } = poster.fitted([{ text: stat.figure, max: 75 }], { x, y: top, width: column, size: 'title', weight: 800, color: INK })
            poster.text(stat.unit, { x, y: bottom + poster.cqi(TICKET.statUnitGap) + note * 0.1, size: 'note', maxWidth: column, color: INK, maxLines: 1 })
          })
        },
      })
    }
    const bodyTop = first + hole
    const free = (second - bodyTop - sections.reduce((sum, section) => sum + section.height, 0)) / (sections.length + 1)
    let y = bodyTop + free
    for (const section of sections) {
      section.draw(y)
      y += section.height + free
    }

    const footY = second + hole + (box.y + box.height - second - hole - note) / 2
    // The host keeps its size at the end; the credit takes the room that is left.
    const foot = { y: footY, size: 'note', color: INK, maxLines: 1 } as const
    poster.text(SITE_HOST, { ...foot, x: inner.x, font: 'mono', weight: 500, align: 'end', maxWidth: inner.width })
    const host = ctx.measureText(SITE_HOST).width
    poster.text(FOOT, { ...foot, x: inner.x, weight: 700, maxWidth: inner.width - host - note, minSize: note * 0.7 })
  })
}
