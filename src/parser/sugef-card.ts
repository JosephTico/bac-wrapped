import type { ControlTotal, Currency, Transaction, TransactionKind } from '../domain/types'
import { purchaseSectionKind } from './card-rows'
import type { TextItem, TextLine } from './extract'
import { feeConcept, plain } from './fees'
import { interestConcept } from './interest'
import { clean, currencyOfColumn, fromCents, isAmount, isoDate, rightEdge, toCents } from './text'

/**
 * The movements part of the card statement layout the regulator (SUGEF) sets
 * for every bank: `MOVIMIENTOS DE LA TARJETA DE CRÉDITO` with a payments
 * section, a purchases section (rows grouped under a card mask and its
 * cardholder), the interest lines, other charges, voluntary products and
 * collection charges, each closed by its printed total. Banks word the headings
 * and draw the columns their own way; a `CardLayout` says how.
 */
export type CardSection = 'payments' | 'purchases' | 'interest' | 'other-charges' | 'voluntary' | 'collection'

export interface CardLayout {
  /** Section headings, matched against the line's text. */
  sections: [RegExp, CardSection][]
  /** Lines that close the movement sections. */
  ends: RegExp[]
  /** A card-group line: the card's last four digits (when printed) and the cardholder. */
  cardGroup: (line: TextLine) => { card?: string; cardholder?: string } | undefined
  /** The printed total of the payments section; the bank prints it positive or negative. */
  paymentsTotal: RegExp
  /** The printed total of the purchases section, which also prints the period's dates. */
  purchasesTotal: RegExp
  /** The kind of a credit in the payments section. */
  paymentKind: (description: string) => TransactionKind
  /** A row's description and place from its text items after the date (amounts left out). */
  describe: (words: TextItem[]) => { description: string; place?: string }
  /** Where an interest concept prints when its amounts sit on a row of their own: on the row above them or below. */
  interestConcept: 'above' | 'below'
}

type Sums = Record<Currency, number>
type Totals = 'purchases' | 'payments' | 'interest' | 'charges'

export interface CardMovements {
  /** Rows without account; interest rows have no date (the caller dates them on the cut). */
  rows: Omit<Transaction, 'id' | 'accountId'>[]
  /** Signed cents per currency of the rows each printed total covers (payments as positive credits). */
  read: Record<Totals, Sums>
  /** The printed totals in cents; charges add the other-charges, voluntary and collection totals. */
  printed: Partial<Record<Totals, Sums>>
  /** The first date of the purchases total (`del … al …`). */
  periodStart?: string
  /** The first card group's digits. */
  principalCard?: string
}

const DATE = /(\d{2})\/(\d{2})\/(\d{4})/
const CHARGES: readonly CardSection[] = ['other-charges', 'voluntary', 'collection']
/** A column head: the item that ends in the currency it holds (`colones`, `US$`, `US dólares`, `Interés en US`). */
const COLUMN_HEAD = /(?:\bcolones|US\$|\bUS d[oó]lares|\ben US)$/i
const zero = (): Sums => ({ CRC: 0, USD: 0 })

/** `dd/mm/yyyy` → ISO, anywhere in the text. */
export function longDate(text: string): string | undefined {
  const match = DATE.exec(text)
  return match ? isoDate(Number(match[3]), Number(match[2]), Number(match[1])) : undefined
}

/** The value of a front-block row `Label  value`: the items after the label, left of `maxX`. */
export function headerValue(line: TextLine, label: string, maxX: number): string | undefined {
  if (!line.text.startsWith(label)) return undefined
  const value = line.items.filter((item) => item.x > line.items[0].x + 1 && item.x < maxX)
  return clean(value.map((item) => item.text).join(' ')) || undefined
}

/**
 * Amount items of a row, with a lone `-` folded into the amount after it
 * (`Total pagos recibidos: -  123.45` prints the sign apart).
 */
function amountItems(items: TextItem[]): TextItem[] {
  const amounts: TextItem[] = []
  items.forEach((item, index) => {
    if (!isAmount(item.text)) return
    const sign = items[index - 1]?.text === '-' ? '-' : ''
    amounts.push({ ...item, text: sign + item.text })
  })
  return amounts
}

export function readCardMovements(lines: readonly TextLine[], layout: CardLayout): CardMovements {
  const rows: CardMovements['rows'] = []
  const read: Record<Totals, Sums> = { purchases: zero(), payments: zero(), interest: zero(), charges: zero() }
  const printed: CardMovements['printed'] = {}
  let periodStart: string | undefined
  let principalCard: string | undefined
  let section: CardSection | undefined
  /** Right edges of the section's amount columns, left to right: colones first. */
  let columns: number[] = []
  let card: string | undefined
  let cardholder: string | undefined
  /** An interest concept waiting for its amounts on the next row, or amounts waiting for their concept. */
  let pendingConcept: string | undefined
  let pendingAmounts: TextItem[] | undefined

  const currencyOf = (item: TextItem): Currency => currencyOfColumn(item, columns)
  const byCurrency = (amounts: TextItem[]) => {
    const sums = zero()
    for (const item of amounts) sums[currencyOf(item)] += toCents(item.text)
    return sums
  }
  const interestRows = (label: string, amounts: TextItem[]) => {
    for (const item of amounts) {
      const cents = toCents(item.text)
      if (cents === 0) continue
      read.interest[currencyOf(item)] += cents
      rows.push({
        date: '',
        description: label,
        currency: currencyOf(item),
        amount: fromCents(Math.abs(cents)),
        direction: cents > 0 ? 'out' : 'in',
        kind: 'interest',
        interestConcept: interestConcept(label),
      })
    }
  }

  for (const line of lines) {
    const text = clean(line.text)
    const heading = layout.sections.find(([pattern]) => pattern.test(text))
    if (heading) {
      section = heading[1]
      card = cardholder = pendingConcept = pendingAmounts = undefined
      columns = []
      continue
    }
    if (layout.ends.some((pattern) => pattern.test(text))) {
      section = undefined
      continue
    }
    if (!section) continue

    const amounts = amountItems(line.items)
    const words = line.items.filter((item) => item.text !== '-' && !amounts.some((amount) => amount.x === item.x))
    const date = /^\d{2}\/\d{2}\/\d{4}$/.test(line.items[0].text) ? longDate(line.items[0].text) : undefined
    // Column heads may run over two lines (`Transacciones en` above `colones`): every head of the section counts.
    const heads = amounts.length === 0 && !date ? line.items.filter((item) => COLUMN_HEAD.test(item.text)) : []
    if (heads.length > 0) {
      for (const edge of heads.map(rightEdge)) if (!columns.some((known) => Math.abs(known - edge) < 3)) columns.push(edge)
      columns.sort((a, b) => a - b)
      continue
    }
    const group = layout.cardGroup(line)
    if (group) {
      card = group.card
      cardholder = group.cardholder
      principalCard ??= card
      continue
    }

    if (/^Total/i.test(text)) {
      if (columns.length < 2) continue
      const sums = byCurrency(amounts)
      if (layout.paymentsTotal.test(text)) printed.payments = { CRC: Math.abs(sums.CRC), USD: Math.abs(sums.USD) }
      else if (layout.purchasesTotal.test(text)) {
        periodStart ??= longDate(text)
        printed.purchases = sums
      } else if (section === 'interest') printed.interest = sums
      else if (CHARGES.includes(section)) {
        const total = (printed.charges ??= zero())
        total.CRC += sums.CRC
        total.USD += sums.USD
      }
      continue
    }
    if (columns.length < 2) continue

    if (section === 'interest') {
      const label = words.length > 0 ? clean(words.map((item) => item.text).join(' ')) : undefined
      if (label && amounts.length > 0) interestRows(label, amounts)
      else if (layout.interestConcept === 'above') {
        if (label) pendingConcept = label
        else if (pendingConcept) {
          interestRows(pendingConcept, amounts)
          pendingConcept = undefined
        }
      } else if (amounts.length > 0) pendingAmounts = amounts
      else if (label && pendingAmounts) {
        interestRows(label, pendingAmounts)
        pendingAmounts = undefined
      }
      continue
    }

    if (!date || amounts.length === 0) continue
    const { description, place } = layout.describe(words.slice(1))
    const holder = { ...(card ? { card } : {}), ...(cardholder ? { cardholder } : {}) }

    if (section === 'payments') {
      const sums = byCurrency(amounts)
      for (const currency of ['CRC', 'USD'] as const) {
        const cents = -sums[currency]
        if (cents === 0) continue
        read.payments[currency] += cents
        rows.push({
          date,
          description,
          ...(place ? { place } : {}),
          currency,
          amount: fromCents(Math.abs(cents)),
          direction: cents > 0 ? 'in' : 'out',
          kind: layout.paymentKind(description),
          ...holder,
        })
      }
      continue
    }

    for (const item of amounts) {
      const cents = toCents(item.text)
      if (cents === 0) continue
      const currency = currencyOf(item)
      if (section === 'purchases') read.purchases[currency] += cents
      else read.charges[currency] += cents
      const kind = movementKind(section, description, cents)
      rows.push({
        date,
        description,
        ...(place ? { place } : {}),
        currency,
        amount: fromCents(Math.abs(cents)),
        direction: cents < 0 ? 'in' : 'out',
        kind,
        ...holder,
        ...(kind === 'fee' ? { feeConcept: feeConcept(description) } : {}),
      })
    }
  }
  return { rows, read, printed, periodStart, principalCard }
}

function movementKind(section: CardSection, description: string, cents: number): TransactionKind {
  switch (section) {
    case 'purchases':
      if (/^(?:IMPUESTO (?:AL )?VALOR AGREGADO|IVA)\b/.test(plain(description))) return 'tax'
      return purchaseSectionKind(description, cents)
    case 'other-charges':
    case 'collection':
      return cents < 0 ? 'refund' : 'fee'
    default:
      return 'other'
  }
}

/** One control per printed total and currency, in the order `labels` gives. */
export function cardControls(accountId: string, movements: CardMovements, labels: readonly Totals[]): ControlTotal[] {
  return labels.flatMap((label) => {
    const totals = movements.printed[label]
    if (!totals) return []
    return (['CRC', 'USD'] as const).map((currency) => ({
      accountId,
      label,
      currency,
      expected: fromCents(totals[currency]),
      actual: fromCents(movements.read[label][currency]),
    }))
  })
}
