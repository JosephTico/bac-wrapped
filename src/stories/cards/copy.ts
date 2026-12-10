import { BANK_NAMES, type BankId } from '../../domain/types'
import { formatColones, formatPercent, plural, pluralNoun } from '../../format'
import type { CardStat } from '../../insights/types'

export const TEASER = 'Tenés una tarjeta favorita.'
const MAX_CARDS = 4

const list = new Intl.ListFormat('es', { type: 'conjunction' })

/** A known bank after a card, as people say it: acronyms take the article. */
const OF_BANK: Record<Exclude<BankId, 'other'>, string> = { bac: 'del BAC', bcr: 'del BCR', promerica: 'de Promerica', davibank: 'de Davibank', davivienda: 'de Davivienda', bn: 'del Banco Nacional', credisiman: 'de Credisiman' }

/** The card's bank by name: a bank read with AI goes by the name its statement prints. */
function bankName(card: CardStat): string {
  return card.bank === 'other' ? (card.bankName ?? BANK_NAMES.other) : BANK_NAMES[card.bank]
}

/** The card's bank after the card: `del BCR`, `de Banco Uno`. A printed name takes no article, since it may already carry one. */
function ofBank(card: CardStat): string {
  return card.bank === 'other' ? (card.bankName ? `de ${card.bankName}` : 'de otro banco') : OF_BANK[card.bank]
}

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
  /** What the poster prints in its place, with no digits: `MASTERCARD`, `Débito`, `BCR · VISA`. */
  name: string
  /** The card inside a sentence of the text alternative: `la MASTERCARD`, `la de débito del BCR`. */
  spoken: string
  /** The product as the statement prints it: `CASH BACK PREMIUM`. */
  plan: string | null
  share: number
  figure: string
  /** `611 compras`, on the figure's baseline. */
  count: string
  /** `sobre todo en Automercado`, under them. */
  merchant: string | null
}

/**
 * Up to four cards, the most used first. `banks` are the banks of the whole
 * year: with more than one, every card says whose it is, as its label does.
 */
export function cards(stats: CardStat[], banks: readonly BankId[]): Card[] {
  const several = banks.length > 1
  return [...stats]
    .sort((a, b) => b.share - a.share)
    .slice(0, MAX_CARDS)
    .map((card) => {
      // A debit card is a debit card first, whatever network it runs on; many have no brand at all.
      const name = card.kind === 'debit' ? 'Débito' : (card.brand ?? 'Crédito')
      const spoken = card.kind === 'debit' ? 'la de débito' : card.brand ? `la ${card.brand}` : 'la de crédito'
      return {
        id: card.accountId,
        label: card.label,
        name: several ? `${bankName(card)} · ${name}` : name,
        spoken: several ? `${spoken} ${ofBank(card)}` : spoken,
        plan: card.loyaltyPlan ?? null,
        share: card.share,
        figure: formatPercent(card.share),
        count: plural(card.count, 'compra', 'compras'),
        merchant: card.topMerchant ? `sobre todo en ${card.topMerchant}` : null,
      }
    })
}

/** Where a card's product name goes. */
export type PlanPlace =
  /** A sticker at the end of the strip, its letters at `stretch` percent width (75 is the sticker's own). */
  | { where: 'beside'; stretch: number }
  /** A line of its own under the strip. */
  | { where: 'line' }
  | { where: 'none' }

/**
 * The strip holds the card's name at its start and the product at its end;
 * they never touch and neither is cut. The product is a sticker when it fits
 * in `room` (what the name and the gap leave), squeezed down to half width
 * when it must be; else a line of its own; left out only when the card is
 * narrower than that line. Every length is in the same unit.
 */
export function placePlan(sizes: { inner: number; room: number; wide: number; narrow: number; line: number }): PlanPlace {
  const { inner, room, wide, narrow, line } = sizes
  if (wide <= room) return { where: 'beside', stretch: 75 }
  // Widths run linearly along the width axis between two measured stops; half a point of slack for rounding.
  if (narrow <= room && wide > narrow) return { where: 'beside', stretch: Math.max(50, 50 + (25 * (room - narrow)) / (wide - narrow) - 0.5) }
  return line <= inner ? { where: 'line' } : { where: 'none' }
}

/** The claim around its amount: a poster that hides amounts leaves the claim out. */
export function line(stats: CardStat[]): [before: string, amount: string, after: string] {
  const favourite = stats.reduce((best, card) => (card.share > best.share ? card : best))
  return ['Gastaste ', formatColones(favourite.total.totalCrc), ' con la tarjeta que más usás.']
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

export function describe(stats: CardStat[], banks: readonly BankId[]): string {
  const [first, ...rest] = cards(stats, banks)
  const opening = `Tu tarjeta más usada es ${first.spoken}: pagaste con ella el ${first.figure} de lo que gastaste con tarjeta.`
  if (rest.length === 0) return opening
  return `${opening} Después ${pluralNoun(rest.length, 'sigue', 'siguen')} ${list.format(rest.map((card) => `${card.spoken} con el ${card.figure}`))}.`
}
