import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { posterHoles } from '../kit'
import { BLOCK } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const { quiz } = data
  poster.background()
  poster.livery('chevron')
  if (quiz) {
    const { ctx } = poster
    const top = poster.cqb(BLOCK.top)
    if ('fontStretch' in ctx) ctx.fontStretch = 'condensed'
    const question = poster.text(quiz.question, { x: poster.gutter, y: top, maxWidth: poster.cqi(88), size: 'title', font: 'display', weight: 800, lineHeight: 1.04, maxLines: 3, minSize: poster.size('lead') })
    if ('fontStretch' in ctx) ctx.fontStretch = 'normal'

    // As in the story: the options share what the question and the verdict's row leave of the block.
    const gap = poster.cqb(BLOCK.optionGap)
    const first = question.bottom + poster.cqb(BLOCK.questionGap)
    const free = top + poster.cqb(BLOCK.height) - first - poster.cqb(BLOCK.verdictGap) - poster.cqi(12)
    const height = Math.min(poster.cqb(BLOCK.optionMax), Math.max(poster.cqb(BLOCK.optionMin), (free - 2 * gap) / 3))

    quiz.options.forEach((option, index) => {
      const board = { x: poster.gutter, y: first + index * (height + gap), width: poster.cqi(88), height }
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
      // The engine writes a sum into an option's detail (`₡2,9 M · 17%`): with amounts hidden only its other facts print, and an option left with none is its label alone.
      const facts = option.detail.split(' · ').flatMap((fact) => poster.prose(fact) ?? []).join(' · ')
      const detail = facts ? poster.size('title') + poster.cqi(1.4) : 0
      const label = poster.size('lead') * 1.1
      const y = board.y + (board.height - detail - label) / 2
      if (facts) poster.text(facts, { x, y, maxWidth, size: 'title', font: 'display', weight: 900, lineHeight: 1, maxLines: 1, color: ink })
      poster.text(option.label, { x, y: y + detail, maxWidth, size: 'lead', weight: 700, lineHeight: 1.1, maxLines: 1, color: ink })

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
