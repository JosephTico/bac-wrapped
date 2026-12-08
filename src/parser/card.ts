import type {
  Account,
  CardBrand,
  ControlTotal,
  Currency,
  InterestConcept,
  LoyaltyPeriod,
  ParsedStatement,
  Transaction,
  TransactionKind,
} from '../domain/types'
import { feeConcept } from './fees'
import type { TextItem, TextLine } from './extract'
import {
  clean,
  columnEdges,
  fromCents,
  isAmount,
  last4,
  nearestColumn,
  parseDayMonthYear,
  toCents,
  valueAfter,
} from './text'

const BRANDS: Record<string, CardBrand> = {
  VISA: 'VISA',
  'MASTER CARD': 'MASTERCARD',
  MASTERCARD: 'MASTERCARD',
  'AMERICAN EXPRESS': 'AMEX',
}

const CARD_MASK = /^\*{6,}\d{4}$/
const SECTION = /^([A-G])\) /
const NO_MOVEMENT = 'No se registran transacciones en el periodo.'

/** True when the lines look like a BAC credit card statement. */
export function isCardStatement(lines: TextLine[]): boolean {
  return lines.some((line) => line.text.startsWith('Marca de tarjeta:')) &&
    lines.some((line) => line.text.includes('Detalle de compras del periodo'))
}

interface SummaryCard {
  mask: string
  brand: CardBrand
  plan: string
}

/** One `Número de cuenta` block: header fields, then sections A–G. */
interface Section {
  account: Account
  cutDate?: string
  periodStart?: string
  plan?: string
  cardMasks: string[]
  /** Last four of the card mask heading the current row group. */
  card?: string
  rows: Transaction[]
  /** The `Puntos:` / `Deducción por atraso:` / `Asignados:` block beside the rates table. */
  loyalty: { plan?: string; assigned?: number; lateDeduction?: number }
  /** Sums in cents per control and currency, filled as rows are read. */
  read: Record<'purchases' | 'payments', Record<Currency, number>>
  printed: Partial<Record<'purchases' | 'payments', Record<Currency, number>>>
}

/**
 * Parses a credit card statement. One account per `Número de cuenta`; rows of
 * every card printed in that block (additional cardholders included) belong to it.
 */
export function parseCardLines(lines: TextLine[], fileName: string): ParsedStatement {
  const summary = readSummaryTable(lines)
  const sections: Section[] = []
  let holderName: string | undefined
  let section: Section | undefined
  let letter: string | undefined
  let awaitingHolder = false
  /** `Monto en` columns: [colones, dólares]. */
  let amountColumns: number[] = []
  /** Section A columns: [colones, interés colones, dólares, interés dólares]. */
  let paymentColumns: number[] = []
  let counter = 0
  /** Card last four → cardholder as printed beside its mask. Section A prints masks without names. */
  const holders = new Map<string, string>()

  for (const line of lines) {
    const first = line.items[0]
    if (line.text.startsWith('Marca de tarjeta:')) {
      const brand = BRANDS[valueAfter(line, 'Marca de tarjeta:') ?? '']
      section = {
        account: { id: '', kind: 'credit-card', label: '', brand },
        cardMasks: [],
        loyalty: {},
        rows: [],
        read: { purchases: { CRC: 0, USD: 0 }, payments: { CRC: 0, USD: 0 } },
        printed: {},
      }
      sections.push(section)
      letter = undefined
      continue
    }
    if (!section) continue

    if (awaitingHolder && first.x < 250) {
      holderName ??= clean(first.text)
      awaitingHolder = false
    }
    if (line.text.startsWith('Número de cuenta:')) {
      const digits = last4(valueAfter(line, 'Número de cuenta:') ?? '')
      section.account.id = `cc:${digits}`
      continue
    }
    if (line.text.startsWith('Dueño de la cuenta:')) {
      awaitingHolder = true
      continue
    }
    if (line.text.startsWith('Fecha de corte:')) {
      section.cutDate = parseDayMonthYear(valueAfter(line, 'Fecha de corte:') ?? '')
      continue
    }
    if (line.text.startsWith('Plan de lealtad:')) {
      section.plan = clean(line.text.slice('Plan de lealtad:'.length))
      section.account.loyaltyPlan = section.plan
      continue
    }
    if (line.text.startsWith('Saldo Anterior ')) {
      section.periodStart = parseDayMonthYear(line.text.split(' ')[2] ?? '')
      continue
    }
    if (line.text.startsWith('Saldos al corte por rubro')) {
      letter = undefined
      continue
    }
    const plan = /\bPuntos:\s*(.+)$/.exec(line.text)
    const deduction = /\bDeducción por atraso:\s*(\S+)/.exec(line.text)
    const assigned = /\bAsignados:\s*(\S+)/.exec(line.text)
    if (plan) section.loyalty.plan = clean(plan[1])
    if (deduction && isAmount(deduction[1])) section.loyalty.lateDeduction = fromCents(toCents(deduction[1]))
    if (assigned && isAmount(assigned[1])) section.loyalty.assigned = fromCents(toCents(assigned[1]))
    if (plan || deduction || assigned) continue
    const heading = SECTION.exec(line.text)
    if (heading) {
      // A section repeats its heading after a page break; its open group carries on.
      if (heading[1] !== letter) section.card = undefined
      letter = heading[1]
      continue
    }
    if (!letter) continue

    const montoEdges = columnEdges(line, 'Monto en')
    if (montoEdges.length === 2) {
      amountColumns = montoEdges
      continue
    }
    const transactionEdges = columnEdges(line, 'Transacción')
    const interestEdges = columnEdges(line, 'Interés en')
    if (transactionEdges.length === 2 && interestEdges.length === 2) {
      paymentColumns = [transactionEdges[0], interestEdges[0], transactionEdges[1], interestEdges[1]]
      continue
    }
    if (CARD_MASK.test(first.text)) {
      if (!section.cardMasks.includes(first.text)) section.cardMasks.push(first.text)
      section.card = last4(first.text)
      const name = clean(line.items.slice(1).map((item) => item.text).join(' '))
      if (name.length > (holders.get(section.card)?.length ?? 0)) holders.set(section.card, name)
      continue
    }
    if (line.text === NO_MOVEMENT) continue

    if (line.text.startsWith('Total de pagos recibidos')) {
      section.printed.payments = sumByCurrency(line.items.filter((item) => isAmount(item.text)), paymentColumns, true)
      continue
    }
    if (line.text.startsWith('Total de compras del periodo')) {
      section.printed.purchases = sumByCurrency(line.items.filter((item) => isAmount(item.text)), amountColumns, false)
      continue
    }
    if (line.text.startsWith('Total por concepto')) continue

    const id = () => `t${++counter}`
    if (letter === 'A') readPayment(line, section, paymentColumns, id)
    else if (letter === 'C') readInterest(line, section, amountColumns, id)
    else readMovement(line, section, letter, amountColumns, id)
  }

  const statementDate = sections.find((candidate) => candidate.cutDate)?.cutDate
  if (!statementDate) throw new Error('card statement without a cut date')

  const accounts: Account[] = []
  const transactions: Transaction[] = []
  const controls: ControlTotal[] = []
  const loyalty: LoyaltyPeriod[] = []
  for (const block of sections) {
    const { account } = block
    const principal = principalCard(block, summary)
    account.label = `${account.brand ?? 'TARJETA'} ···${principal ?? account.id.slice(3)}`
    if (principal) account.principalCard = principal
    const { plan = block.plan, assigned, lateDeduction } = block.loyalty
    if (plan && assigned !== undefined) loyalty.push({ accountId: account.id, plan, assigned, lateDeduction: lateDeduction ?? 0 })
    if (!accounts.some((known) => known.id === account.id)) accounts.push(account)
    for (const row of block.rows) {
      row.accountId = account.id
      if (row.date === '') row.date = block.cutDate ?? statementDate
      const cardholder = row.card && holders.get(row.card)
      if (cardholder) row.cardholder = cardholder
      transactions.push(row)
    }
    for (const label of ['purchases', 'payments'] as const) {
      const printed = block.printed[label]
      if (!printed) continue
      for (const currency of ['CRC', 'USD'] as const) {
        controls.push({
          accountId: account.id,
          label,
          currency,
          expected: fromCents(printed[currency]),
          actual: fromCents(block.read[label][currency]),
        })
      }
    }
  }

  return {
    fileName,
    kind: 'credit-card',
    statementDate,
    periodStart: sections.find((candidate) => candidate.periodStart)?.periodStart,
    holderName,
    accounts,
    transactions,
    controls,
    loyalty,
  }
}

/** Front-page table: one row per principal card with its brand and loyalty plan. */
function readSummaryTable(lines: TextLine[]): SummaryCard[] {
  const cards: SummaryCard[] = []
  for (const line of lines) {
    if (line.text.startsWith('Marca de tarjeta:')) break
    const [mask, brand, plan] = line.items
    if (mask && brand && CARD_MASK.test(mask.text) && BRANDS[brand.text]) {
      cards.push({ mask: mask.text, brand: BRANDS[brand.text], plan: clean(plan?.text ?? '') })
    }
  }
  return cards
}

/** Last 4 of the principal card: printed in both the block and the front table, else matched by brand and plan. */
function principalCard(section: Section, summary: SummaryCard[]): string | undefined {
  const shared = summary.find((card) => section.cardMasks.includes(card.mask))
  if (shared) return last4(shared.mask)
  const byPlan = summary.filter(
    (card) => card.brand === section.account.brand && card.plan !== '' && (section.plan ?? '').startsWith(card.plan),
  )
  if (byPlan.length === 1) return last4(byPlan[0].mask)
  const first = section.cardMasks[0]
  return first ? last4(first) : undefined
}

function sumByCurrency(amounts: TextItem[], columns: number[], payment: boolean): Record<Currency, number> {
  const sums: Record<Currency, number> = { CRC: 0, USD: 0 }
  for (const item of amounts) {
    const column = nearestColumn(item, columns)
    // Payment totals print negatives; the read side sums them as positive inflows.
    const cents = payment ? -toCents(item.text) : toCents(item.text)
    sums[columnCurrency(column, columns.length)] += cents
  }
  return sums
}

function columnCurrency(column: number, columnCount: number): Currency {
  return column < columnCount / 2 ? 'CRC' : 'USD'
}

/** Rows start `[reference] date concept …`; returns the date index or -1. */
function dateIndex(items: TextItem[]): number {
  return items.findIndex((item, index) => index < 2 && parseDayMonthYear(item.text) !== undefined)
}

function readPayment(line: TextLine, section: Section, columns: number[], id: () => string): void {
  const at = dateIndex(line.items)
  if (at === -1) return
  const date = parseDayMonthYear(line.items[at].text) ?? ''
  const reference = at > 0 ? line.items[0].text : undefined
  const rest = line.items.slice(at + 1)
  const description = clean(rest.filter((item) => !isAmount(item.text)).map((item) => item.text).join(' '))
  const sums = sumByCurrency(rest.filter((item) => isAmount(item.text)), columns, true)
  for (const currency of ['CRC', 'USD'] as const) {
    const cents = sums[currency]
    if (cents === 0) continue
    section.read.payments[currency] += cents
    section.rows.push({
      id: id(),
      accountId: '',
      date,
      description,
      currency,
      amount: fromCents(Math.abs(cents)),
      direction: cents > 0 ? 'in' : 'out',
      kind: description.startsWith('PAGO RED PUNTOS') ? 'points-redemption' : 'card-payment',
      reference,
      card: section.card,
    })
  }
}

/** Section C prints one undated line per interest concept, in both currencies. */
function readInterest(line: TextLine, section: Section, columns: number[], id: () => string): void {
  const amounts = line.items.filter((item) => isAmount(item.text))
  if (amounts.length === 0) return
  const description = clean(line.items.filter((item) => !isAmount(item.text)).map((item) => item.text).join(' '))
  for (const item of amounts) {
    const cents = toCents(item.text)
    if (cents === 0) continue
    section.rows.push({
      id: id(),
      accountId: '',
      date: '',
      description,
      currency: columnCurrency(nearestColumn(item, columns), columns.length),
      amount: fromCents(Math.abs(cents)),
      direction: cents > 0 ? 'out' : 'in',
      kind: 'interest',
      interestConcept: interestConcept(description),
    })
  }
}

/** Sections B, D, E, F, G: `[reference] date concept [place] currency amount`. */
function readMovement(line: TextLine, section: Section, letter: string, columns: number[], id: () => string): void {
  const at = dateIndex(line.items)
  if (at === -1) return
  const currencyAt = line.items.findIndex((item, index) => index > at && (item.text === 'CRC' || item.text === 'USD'))
  const amounts = line.items.slice(at + 1).filter((item) => isAmount(item.text))
  if (amounts.length === 0) return
  const textEnd = currencyAt === -1 ? line.items.indexOf(amounts[0]) : currencyAt
  const [concept, ...place] = line.items.slice(at + 1, textEnd)
  const description = clean(concept?.text ?? '')

  for (const item of amounts) {
    const cents = toCents(item.text)
    const currency = columnCurrency(nearestColumn(item, columns), columns.length)
    if (letter === 'B') section.read.purchases[currency] += cents
    const kind = movementKind(letter, description, cents)
    section.rows.push({
      id: id(),
      accountId: '',
      date: parseDayMonthYear(line.items[at].text) ?? '',
      description,
      place: place.length > 0 ? clean(place.map((part) => part.text).join(' ')) : undefined,
      currency,
      amount: fromCents(Math.abs(cents)),
      direction: cents < 0 ? 'in' : 'out',
      kind,
      reference: at > 0 ? line.items[0].text : undefined,
      card: section.card,
      ...(kind === 'fee' ? { feeConcept: feeConcept(description) } : {}),
    })
  }
}

function movementKind(letter: string, description: string, cents: number): TransactionKind {
  switch (letter) {
    case 'B':
      return cents < 0 ? 'refund' : 'purchase'
    case 'D':
      return description.startsWith('IVA -') ? 'tax' : 'fee'
    case 'F':
      return 'fee'
    case 'G':
      return 'refund'
    default:
      return 'other'
  }
}

/** First match wins: the period-specific lines come before the general ones. */
const INTEREST_CONCEPTS: [RegExp, InterestConcept][] = [
  [/^Reversión de intereses corrientes del periodo anterior/i, 'provisional-reversal'],
  [/^Reversión de intereses/i, 'reversal'],
  [/corrientes del periodo actual/i, 'provisional'],
  [/moratorios/i, 'late'],
  [/vencidos/i, 'overdue'],
  [/^Monto por intereses (?:corrientes|no bonificables|otras líneas)/i, 'charged'],
]

function interestConcept(description: string): InterestConcept {
  return INTEREST_CONCEPTS.find(([pattern]) => pattern.test(description))?.[1] ?? 'other'
}
