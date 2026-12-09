import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { END, extra, layout, rows, verdictLines } from './copy'

const OFF = -99999

export function poster(poster: Poster, data: WrappedData): void {
  const costs = data.bankCosts
  if (!costs) return
  const list = rows(costs)
  const y = layout(list.length)
  const end = poster.cqi(END)
  const [labelSize, stickerSize] = y.compact ? (['body', 'lead'] as const) : (['lead', 'title'] as const)
  const lineHeight = poster.size(labelSize) * 1.12
  poster.background()
  poster.livery('arc')

  list.forEach((row, index) => {
    const middle = poster.cqb(y.rows + (index + 0.5) * y.row)
    const amount = poster.money(formatColones(row.amount))
    const tone = row.kind === 'earned' ? 'accent' : 'ink-on-board'
    const sticker = poster.sticker(amount, { x: OFF, y: OFF, size: stickerSize, tone })
    poster.sticker(amount, { x: end - sticker.width, y: middle - sticker.height / 2, size: stickerSize, tone })
    const label = { maxWidth: end - poster.gutter - sticker.width - poster.cqi(3), weight: 700, size: labelSize }
    const lines = poster.text(row.label, { ...label, x: OFF, y: OFF }).lines.length
    poster.text(row.label, { ...label, x: poster.gutter, y: middle - (lines * lineHeight) / 2 })
  })

  poster.ctx.fillStyle = poster.color('--color-fg')
  poster.ctx.fillRect(poster.gutter, poster.cqb(y.rule), end - poster.gutter, 4)
  const [first, second, amount] = verdictLines(costs, data.banks.length)
  poster.fitted([first, second, `${poster.money(amount)}.`], { y: poster.cqb(y.verdict), width: end - poster.gutter })
  const line = extra(costs, data.coverage.cards)
  if (line) poster.text(line, { y: poster.cqb(y.extra), size: 'body', maxWidth: end - poster.gutter })
  poster.footer()
}
