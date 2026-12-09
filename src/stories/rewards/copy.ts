import { formatColones, formatCount, formatDecimal, plural } from '../../format'
import type { RewardsInsight, RewardsPlan, WrappedData } from '../../insights/types'
import { ALL_SHOWN, sentences, type Shown } from '../../share/shown'

export const TEASER = 'Las tarjetas también te devolvieron algo.'
/** What a plan earned is worked out from the running balances of the statements: said once, quietly. */
export const ESTIMATE = 'estimado con tus estados de cuenta'
/** Over the plans when the figure above them is what was redeemed, not what was earned. */
export const HEADING = 'Lo que ganaste'

/** Everything stops at x 86: the arc livery owns the end edge from y 12 to y 53. */
export const END = 86
/** With more plans than this the closing lines would reach the share bar. */
const MAX_PLANS = 3
/** Where the crawl stops: close enough to read as the figure, short enough for the landing to show. */
export const SHORT = 0.992

const list = new Intl.ListFormat('es-CR', { style: 'long', type: 'conjunction' })

/** How the poster differs from the story: a sum is left out when amounts are hidden (`money` returns null), and a card is named by its brand, never its digits. */
export interface Voice {
  money(text: string): string | null
  card(plan: RewardsPlan): string | undefined
}

const STORY: Voice = { money: (text) => text, card: (plan) => plan.label }

/** A count of what a plan gives: `2 230 millas`, `1 punto`. */
function units(kind: RewardsPlan['kind'], count: number): string {
  switch (kind) {
    case 'points':
      return plural(count, 'punto', 'puntos')
    case 'miles':
      return plural(count, 'milla', 'millas')
    case 'cashback':
      return `${formatCount(count)} de cashback`
  }
}

/** `amount` of every plan, added up by what it gives, largest first. */
function byKind(plans: readonly RewardsPlan[], amount: (plan: RewardsPlan) => number): [RewardsPlan['kind'], number][] {
  const sums = new Map<RewardsPlan['kind'], number>()
  for (const plan of plans) sums.set(plan.kind, (sums.get(plan.kind) ?? 0) + amount(plan))
  return [...sums].filter(([, count]) => count >= 1).sort((a, b) => b[1] - a[1])
}

/** The plans that earned something in the year, most first. A plan with only a balance shows in the closing line. */
function earners(rewards: RewardsInsight): RewardsPlan[] {
  return rewards.plans.filter((plan) => plan.earned >= 1).slice(0, MAX_PLANS)
}

/** There is something to tell: a redemption, or a plan that earned. */
export function available(rewards: RewardsInsight): boolean {
  return rewards.redeemed !== null || earners(rewards).length > 0
}

export interface Figure {
  to: number
  format(value: number): string
  /** Colones: the poster masks it when amounts are hidden. */
  money: boolean
}

export interface Claim {
  lines: [string, string]
  figures: Figure[]
  /** The mono line under the figure: what it counts. */
  tag: string
  /** The figure is what was redeemed, so the plans under it get their own heading and the mark of an estimate. */
  redeemed: boolean
}

/**
 * The claim leads with what is certain. With redemptions it is the colones
 * redeemed. Without, it is what the plans earned: colones when a plan says
 * what its rewards are worth, otherwise the units, a line per kind.
 *
 * Without `amounts` (a poster that hides them) it is told in units alone,
 * and has no figure when cashback is all there is: cashback is colones.
 */
export function claim(rewards: RewardsInsight, amounts = true): Claim {
  const { redeemed } = rewards
  if (redeemed && amounts) {
    return {
      lines: ['TUS TARJETAS', 'TE DEVOLVIERON'],
      figures: [{ to: redeemed.total.totalCrc, format: formatColones, money: true }],
      tag: `en ${plural(redeemed.count, 'canje', 'canjes')}`,
      redeemed: true,
    }
  }
  // Colones only when a plan with a published value earned something. Points with no such value are told in points.
  const worth = amounts ? rewards.plans.reduce((sum, plan) => sum + (plan.valueCrc ?? 0), 0) : 0
  const counted = amounts ? rewards.plans : rewards.plans.filter((plan) => plan.kind !== 'cashback')
  const figures: Figure[] =
    worth >= 1
      ? [{ to: worth, format: formatColones, money: true }]
      : byKind(counted, (plan) => plan.earned)
          .slice(0, 2)
          .map(([kind, count]) => ({ to: count, format: (value) => units(kind, value).toLocaleUpperCase('es-CR'), money: false }))
  return { lines: ['TUS TARJETAS', 'TE DIERON'], figures, tag: ESTIMATE, redeemed: false }
}

function percent(rate: number): string {
  return `${formatDecimal(rate * 100)}%`
}

/** What a plan earned in the year: colones for cashback (a sum, with or without a published value), otherwise its units. Null when it is a sum and sums are hidden. */
function earned(plan: RewardsPlan, voice: Voice): string | null {
  if (plan.kind !== 'cashback') return units(plan.kind, plan.earned)
  return voice.money(plan.valueCrc !== null ? formatColones(plan.valueCrc) : units(plan.kind, plan.earned))
}

export interface PlanRow {
  key: string
  name: string
  amount: string | null
  /** The rate and the card it was earned with, as one sentence. */
  note: string | null
}

export function planRows(rewards: RewardsInsight, voice: Voice = STORY): PlanRow[] {
  return earners(rewards).map((plan) => {
    // `tu tarjeta` reads with any label: a brand, a debit card, or one that starts with its bank.
    const card = voice.card(plan)
    let note: string | null = card ? `Con tu tarjeta ${card}.` : null
    if (plan.rate !== null) note = `${percent(plan.rate)} de lo que gastaste con ${card ? `tu tarjeta ${card}` : 'ella'}.`
    return { key: `${plan.accountId} ${plan.plan}`, name: plan.plan, amount: earned(plan, voice), note }
  })
}

/** What is left to redeem: colones for the plans that say what a unit is worth, units for the rest. */
function waiting(rewards: RewardsInsight, voice: Voice): string[] {
  const colones = rewards.plans.reduce((sum, plan) => sum + (plan.balanceCrc ?? 0), 0)
  const rest = byKind(
    rewards.plans.filter((plan) => plan.balanceCrc === null),
    (plan) => plan.balance,
  )
  return [...(colones >= 1 ? [voice.money(formatColones(colones)) ?? []].flat() : []), ...rest.flatMap(([kind, count]) => (kind === 'cashback' ? (voice.money(units(kind, count)) ?? []) : units(kind, count)))]
}

/** After the plans: what is waiting to be redeemed, and what paying late took away. */
export function closings(rewards: RewardsInsight, voice: Voice = STORY): string[] {
  const lines: string[] = []
  const left = waiting(rewards, voice)
  if (left.length > 0) {
    if (!rewards.redeemed) lines.push('Y no canjeaste nada.')
    else lines.push(`${left.length === 1 && left[0].startsWith('1 ') ? 'Te queda' : 'Te quedan'} ${list.format(left)} sin canjear.`)
  }
  const lost = byKind(rewards.plans, (plan) => plan.lateDeduction).map(([kind, count]) => units(kind, count))
  if (lost.length > 0) lines.push(`Perdiste ${list.format(lost)} por pagar tarde.`)
  return lines
}

/** Where each band starts, in % of the frame. A second figure line pushes the rest down. */
export function layout(figures: number): { claim: number; figure: number; tag: number; rows: number } {
  return figures > 1 ? { claim: 14, figure: 27, tag: 39.5, rows: 44 } : { claim: 14, figure: 27, tag: 37, rows: 42 }
}

/**
 * When each beat lands, in seconds. The claim and an empty slot ask the
 * question; the figure runs for 2.2 s, holds one step short and lands; half a
 * second later come what it counts, the heading when there is one, a plan
 * every 0.4 s, and the closing lines.
 */
export function beats(heading: boolean, plans: number, lines: number): { start: number; run: number; crawl: number; landed: number; tag: number; heading: number; rows: number; closing: number; settle: number } {
  const rows = heading ? 7.2 : 6.8
  const closing = rows + plans * 0.4 + 0.3
  return { start: 3, run: 4.7, crawl: 5.2, landed: 5.7, tag: 6.3, heading: 6.8, rows, closing, settle: closing + lines * 0.4 + 0.4 }
}

/** Seconds on screen: the last line, then time to read it. */
export function seconds(rewards: RewardsInsight): number {
  return Math.ceil(beats(rewards.redeemed !== null, planRows(rewards).length, closings(rewards).length).settle + 2.5)
}

const BRANDS: Voice = { money: (text) => text, card: (plan) => plan.brand }

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const rewards = data.rewards
  if (!rewards) return ''
  const voice: Voice = { money: shown.money, card: BRANDS.card }
  const { lines, figures, redeemed, tag } = claim(rewards, shown.amounts)
  const words = lines.join(' ').toLocaleLowerCase('es-CR')
  const total = list.format(figures.map((figure) => figure.format(figure.to).toLocaleLowerCase('es-CR')))
  const plans = earners(rewards).flatMap((plan) => {
    const rate = plan.rate === null ? null : `el ${percent(plan.rate)} de lo que gastaste con ${plan.brand ? `la ${plan.brand}` : 'ella'}`
    // A plan whose earnings are a hidden sum is told by its rate, or not at all.
    const what = [earned(plan, voice), rate].filter((part) => part !== null).join(', ')
    return what ? `Con el plan ${plan.plan} ganaste ${what}.` : []
  })
  return sentences(
    figures.length > 0 && `${words.charAt(0).toLocaleUpperCase('es-CR')}${words.slice(1)} ${total}${redeemed ? ` ${tag}` : ''}.`,
    ...plans,
    (plans.length > 0 || !redeemed) && 'Lo que ganaste es un estimado con tus estados de cuenta.',
    ...closings(rewards, voice),
  )
}
