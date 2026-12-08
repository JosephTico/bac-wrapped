import { formatColones, formatCount, formatPercent } from '../../format'
import type { CardStat } from '../../insights/types'

export const TEASER = 'Tenés una tarjeta consentida.'
const MAX_CARDS = 4

/** Board and sticker tones, front card first. */
export const TONES = [
  { board: 'ink', sticker: 'fluor' },
  { board: 'cobalt', sticker: 'cream' },
  { board: 'tomato', sticker: 'cream' },
  { board: 'jade', sticker: 'cream' },
] as const

export interface Card {
  id: string
  /** Masked label: shown in the story, never on the poster. */
  label: string
  /** What the poster and the text alternative print in its place. */
  brand: string
  plan: string | null
  share: number
  figure: string
  /** `611 compras`, on the figure's baseline. */
  count: string
  /** `sobre todo en Automercado`, under them. */
  merchant: string | null
}

/** Up to four cards, the most used first. */
export function cards(stats: CardStat[]): Card[] {
  return [...stats]
    .sort((a, b) => b.share - a.share)
    .slice(0, MAX_CARDS)
    .map((card) => {
      const count = card.count === 1 ? '1 compra' : `${formatCount(card.count)} compras`
      return {
        id: card.accountId,
        label: card.label,
        brand: card.brand ?? 'TARJETA',
        plan: card.loyaltyPlan ?? null,
        share: card.share,
        figure: formatPercent(card.share),
        count,
        merchant: card.topMerchant ? `sobre todo en ${card.topMerchant}` : null,
      }
    })
}

/** The claim around its amount, so the poster can mask the amount. */
export function line(stats: CardStat[]): [before: string, amount: string, after: string] {
  const favourite = stats.reduce((best, card) => (card.share > best.share ? card : best))
  return [`Tu consentida: ${formatPercent(favourite.share)} de todo lo que gastaste con tarjeta, `, formatColones(favourite.total.totalCrc), '.']
}

/**
 * The stack, in frame units: cards 78cqi wide at 1.586:1 from y 18, each
 * lower one showing a 9cqb strip under the one before. The line sits
 * `LINE_GAP` under the last card.
 */
export const STACK_TOP = 18
export const STRIP = 9
export const LINE_GAP = 2.2

/** Slot 0 is the front and sits level; the ones behind lean one way, then the other. */
export function tilt(slot: number): number {
  return slot === 0 ? 0 : slot % 2 === 1 ? 3 : -3
}

export function describe(stats: CardStat[]): string {
  const [first, ...rest] = cards(stats)
  const opening = `Tu tarjeta más usada: ${first.brand}, ${first.figure} de tus compras.`
  return rest.length > 0 ? `${opening} Después: ${rest.map((card) => `${card.brand}, ${card.figure}`).join('; ')}.` : opening
}
