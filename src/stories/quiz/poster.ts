import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterHoles } from '../top-merchant/poster-parts'

export function poster(poster: Poster, data: WrappedData): void {
  const { quiz } = data
  poster.background()
  poster.livery('chevron')
  if (quiz) {
    const { ctx } = poster
    // The question hangs from the foot of its band, as in the story.
    const question = { y: poster.cqb(16), size: 'title', font: 'display', weight: 800, lineHeight: 1.04, maxLines: 3, minSize: poster.size('lead') } as const
    if ('fontStretch' in ctx) ctx.fontStretch = 'condensed'
    const drawn = poster.text(quiz.question, { ...question, y: -99999 })
    poster.text(quiz.question, { ...question, y: poster.cqb(32) - drawn.lines.length * drawn.size * question.lineHeight })
    if ('fontStretch' in ctx) ctx.fontStretch = 'normal'

    quiz.options.forEach((option, index) => {
      const board = { x: poster.gutter, y: poster.cqb(36 + index * 14), width: poster.cqi(88), height: poster.cqb(12) }
      const right = index === quiz.correctIndex
      let ink = '--vinyl-cream'
      if (right) {
        ink = poster.placard(board, 'fluor').ink
      } else {
        // The ground mixed 20% toward cream.
        ctx.fillStyle = poster.color('color-mix(in oklch, var(--color-bg) 80%, var(--vinyl-cream))')
        ctx.beginPath()
        ctx.roundRect(board.x, board.y, board.width, board.height, poster.cqi(3.2))
        ctx.fill()
      }
      posterHoles(poster, board)

      // Past the hole in the corner, as in the story.
      const x = board.x + poster.cqi(7)
      const mark = poster.cqi(9)
      const maxWidth = board.width - poster.cqi(11) - mark - poster.cqi(3)
      const detail = poster.size('title')
      const label = poster.size('lead') * 1.1
      const top = board.y + (board.height - detail - poster.cqi(1.4) - label) / 2
      poster.text(option.detail, { x, y: top, maxWidth, size: 'title', font: 'display', weight: 900, lineHeight: 1, maxLines: 1, color: ink })
      poster.text(option.label, { x, y: top + detail + poster.cqi(1.4), maxWidth, size: 'lead', weight: 700, lineHeight: 1.1, maxLines: 1, color: ink })

      if (right) {
        // The check, on the same 24-unit grid as the story's icon.
        const unit = mark / 24
        const left = board.x + board.width - poster.cqi(4) - mark
        const up = board.y + (board.height - mark) / 2
        ctx.strokeStyle = poster.color(ink)
        ctx.lineWidth = 2 * unit
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(left + 4.5 * unit, up + 12.5 * unit)
        ctx.lineTo(left + 9.5 * unit, up + 17.5 * unit)
        ctx.lineTo(left + 19.5 * unit, up + 6.5 * unit)
        ctx.stroke()
      }
    })
  }
  poster.footer()
}
