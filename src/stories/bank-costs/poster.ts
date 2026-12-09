import { formatColones } from '../../format'
import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { END, extra, layout, net, rows, teaser, verdictLines } from './copy'

const OFF = -99999

/** A sentence on two lines, broken at the space that leaves the longer line shortest. */
function halves(text: string): string[] {
  const words = text.split(' ')
  const longest = (lines: string[]) => Math.max(...lines.map((line) => line.length))
  let best = [text]
  for (let cut = 1; cut < words.length; cut++) {
    const lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')]
    if (best.length === 1 || longest(lines) < longest(best)) best = lines
  }
  return best
}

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

  // With amounts hidden the rows are labels alone, so the story's opening line heads them as a claim, and what stands under it moves down by the room it takes.
  let shift = 0
  if (poster.options.hideAmounts) {
    const claim = poster.fitted(halves(teaser(costs, data.banks.length)), { y: poster.cqb(13), width: end - poster.gutter })
    shift = Math.max(0, claim.bottom + poster.cqb(4) - poster.cqb(y.rows))
  }

  list.forEach((row, index) => {
    const middle = poster.cqb(y.rows + (index + 0.5) * y.row) + shift
    // With amounts hidden a row is its label, with the row's width to itself.
    const amount = poster.money(formatColones(row.amount))
    const tone = row.kind === 'earned' ? 'accent' : 'ink-on-board'
    let taken = 0
    if (amount !== null) {
      const sticker = poster.sticker(amount, { x: OFF, y: OFF, size: stickerSize, tone })
      poster.sticker(amount, { x: end - sticker.width, y: middle - sticker.height / 2, size: stickerSize, tone })
      taken = sticker.width + poster.cqi(3)
    }
    const label = { maxWidth: end - poster.gutter - taken, weight: 700, size: labelSize }
    const lines = poster.text(row.label, { ...label, x: OFF, y: OFF }).lines.length
    poster.text(row.label, { ...label, x: poster.gutter, y: middle - (lines * lineHeight) / 2 })
  })

  // Hidden, the verdict stays only where its words are a whole sentence (`saliste ganando`): `te costó` says nothing without its sum.
  const [first, second, sum] = verdictLines(costs, data.banks.length)
  const amount = poster.money(sum)
  const verdict = amount !== null ? [first, second, `${amount}.`] : net(costs) >= 0 ? [first, `${second}.`] : null
  let extraY = poster.cqb(amount !== null ? y.extra : y.rule) + shift
  if (verdict) {
    poster.ctx.fillStyle = poster.color('--color-fg')
    poster.ctx.fillRect(poster.gutter, poster.cqb(y.rule) + shift, end - poster.gutter, 4)
    const drawn = poster.fitted(verdict, { y: poster.cqb(y.verdict) + shift, width: end - poster.gutter })
    if (amount === null) extraY = drawn.bottom + poster.cqb(4)
  }
  const line = extra(costs, data.coverage.cards)
  if (line) poster.text(line, { y: extraY, size: 'body', maxWidth: end - poster.gutter })
  poster.footer()
}
