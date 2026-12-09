import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { claim, closings, END, ESTIMATE, HEADING, layout, planRows, type Voice } from './copy'

const OFF = -99999

/** The story's settled frame. A card is named by its brand, never its digits. */
export function poster(poster: Poster, data: WrappedData): void {
  const rewards = data.rewards
  if (!rewards) return
  const voice: Voice = { money: (text) => poster.money(text), card: (plan) => plan.brand }
  // With amounts hidden the claim is told in units (miles, points), or not at all when cashback is all there is.
  const { lines, figures, tag, redeemed } = claim(rewards, !poster.options.hideAmounts)
  const plans = planRows(rewards, voice)
  const y = layout(figures.length)
  const x = poster.gutter
  const width = poster.cqi(END) - x
  const lead = poster.size('lead') * 1.12
  const gap = poster.cqi(3.2)
  poster.background()
  poster.livery('arc')

  // The heading, the plans and the closing lines flow as in the story: each starts where the last one ended.
  let top = poster.cqb(y.rows)
  if (figures.length > 0) {
    poster.fitted(lines, { x, width, y: poster.cqb(y.claim) })
    poster.fitted(
      figures.map((figure) => figure.format(figure.to)),
      { x, width, y: poster.cqb(y.figure), size: figures.length > 1 ? 'headline' : 'figure' },
    )
    poster.tag(tag, { x, maxWidth: width, y: poster.cqb(y.tag) })
  } else {
    top = poster.cqb(y.claim)
  }
  if ((redeemed || figures.length === 0) && plans.length > 0) {
    top = poster.text(HEADING, { x, y: top, maxWidth: width, size: 'body' }).bottom
    top = poster.tag(ESTIMATE, { x, maxWidth: width, y: top + poster.cqi(0.8) }).bottom + gap
  }
  for (const plan of plans) {
    // A plan whose earnings are a sum is its name and its rate.
    const sticker = plan.amount === null ? null : poster.sticker(plan.amount, { x: OFF, y: OFF })
    const height = Math.max(sticker?.height ?? 0, lead)
    if (plan.amount !== null && sticker) poster.sticker(plan.amount, { x: x + width - sticker.width, y: top + (height - sticker.height) / 2 })
    poster.text(plan.name, { x, y: top + (height - lead) / 2, maxWidth: width - (sticker ? sticker.width + poster.cqi(3) : 0), weight: 700, maxLines: 1 })
    top += height
    if (plan.note) top = poster.text(plan.note, { x, y: top + poster.cqi(0.8), maxWidth: width, size: 'note' }).bottom
    top += gap
  }
  top += poster.cqi(1.6)
  for (const line of closings(rewards, voice)) {
    top = poster.text(line, { x, y: top, maxWidth: width, size: 'body' }).bottom + poster.cqi(1.6)
  }
  poster.footer()
}
