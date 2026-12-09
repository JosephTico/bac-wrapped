import type { Account, CardBrand, ControlTotal, Currency, LoyaltyPeriod, ParsedStatement, Transaction, TransactionKind } from '../domain/types'
import { purchaseSectionKind } from './card-rows'
import type { TextItem, TextLine } from './extract'
import { feeConcept, plain } from './fees'
import type { StatementFormat } from './format'
import { interestConcept } from './interest'
import { clean, currencyOfColumn, fromCents, isAmount, isoDate, rightEdge, toCents } from './text'

/**
 * Banco Promerica credit card statement (Oracle Reports): one account per
 * file, a front block of `Label  value` rows, then `MOVIMIENTOS DE LA TARJETA
 * DE CRÉDITO` with sections headed `Detalle de pagos del periodo`, `Detalle de
 * compras del periodo` (rows grouped under `XXXX-XXXX-XXXX-1234  NAME`),
 * `Detalle de intereses`, `Detalle de otros cargos`, `Detalle de productos y
 * servicios de elección voluntaria` and `Cargos por gestión evidenciable de
 * cobro`. Amounts carry a leading `-` when negative and sit in a colones and a
 * dollars column (payments: transaction and interest per currency).
 */
export const promericaCard: StatementFormat = {
  bank: 'promerica',
  detect: (lines) =>
    lines.some((line) => line.text.includes('Banco Promerica de Costa Rica')) &&
    lines.some((line) => /MOVIMIENTOS DE LA TARJETA DE CR[ÉE]DITO/.test(line.text)),
  parse: (lines, fileName) => [parsePromericaLines(lines, fileName)],
}

const BRANDS: Record<string, CardBrand> = { MC: 'MASTERCARD', MASTERCARD: 'MASTERCARD', VISA: 'VISA', AMEX: 'AMEX', 'AMERICAN EXPRESS': 'AMEX' }
const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/
const CARD_MASK = /^X{4}-X{4}-X{4}-(\d{4})?$/

type Section = 'payments' | 'purchases' | 'interest' | 'other-charges' | 'voluntary' | 'collection'

const SECTIONS: [RegExp, Section][] = [
  [/^Detalle de pagos del periodo/i, 'payments'],
  [/^Detalle de compras del periodo/i, 'purchases'],
  [/^Detalle de intereses/i, 'interest'],
  [/^Detalle de otros cargos/i, 'other-charges'],
  [/^Detalle de productos y servicios de elecci[oó]n voluntaria/i, 'voluntary'],
  [/^Cargos por gesti[oó]n evidenciable de cobro/i, 'collection'],
]

function longDate(text: string): string | undefined {
  const match = DATE.exec(text)
  return match ? isoDate(Number(match[3]), Number(match[2]), Number(match[1])) : undefined
}

/** The value of a front-block row: the items after the label, joined. */
function valueOf(line: TextLine, label: string): string | undefined {
  if (!line.text.startsWith(label)) return undefined
  const value = line.items.filter((item) => item.x > (line.items[0].x + 1)).filter((item) => item.x < 320)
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

export function parsePromericaLines(lines: TextLine[], fileName: string): ParsedStatement {
  let accountDigits: string | undefined
  let brand: CardBrand | undefined
  let holderName: string | undefined
  let statementDate: string | undefined
  let periodStart: string | undefined
  let section: Section | undefined
  /** Right edges of the amount columns of the current section, colones first. */
  let columns: number[] = []
  let card: string | undefined
  let cardholder: string | undefined
  let principalCard: string | undefined
  /** A section C concept whose amounts print on the next row. */
  let pendingConcept: string | undefined
  let counter = 0
  const rows: Transaction[] = []
  const read = { purchases: { CRC: 0, USD: 0 }, payments: { CRC: 0, USD: 0 } }
  const printed: Partial<Record<'purchases' | 'payments', Record<Currency, number>>> = {}
  const points: { plan?: string; balance?: number } = {}
  let previous: TextLine | undefined

  const currencyOf = (item: TextItem): Currency => currencyOfColumn(item, columns)
  const byCurrency = (amounts: TextItem[]) => {
    const sums: Record<Currency, number> = { CRC: 0, USD: 0 }
    for (const item of amounts) sums[currencyOf(item)] += toCents(item.text)
    return sums
  }
  const push = (row: Omit<Transaction, 'id' | 'accountId'>) => rows.push({ id: `t${++counter}`, accountId: '', ...row })

  for (const line of lines) {
    const before = previous
    previous = line
    const first = line.items[0]
    const text = line.text

    // `XXXXX1234`: the masked account number, printed a little off the `Número de Cuenta` row.
    const masked = line.page === 1 ? line.items.map((item) => /^X{3,}(\d{4})$/.exec(item.text)?.[1]).find(Boolean) : undefined
    if (masked && !accountDigits) {
      accountDigits = masked
      continue
    }
    if (!brand && line.page === 1 && BRANDS[first.text]) {
      brand = BRANDS[first.text]
      continue
    }
    const holder = valueOf(line, 'Dueño de la cuenta')
    if (holder) {
      holderName ??= holder
      continue
    }
    const cut = valueOf(line, 'Fecha de Corte')
    if (cut) {
      statementDate ??= longDate(cut)
      continue
    }
    // Points box: `Saldo Anterior`, `Débitos`, `Créditos`, `Saldo_Actual`, under the plan's name.
    if (/^Saldo_?Actual$/.test(first.text)) {
      const amount = line.items.find((item) => isAmount(item.text))
      if (amount) points.balance = fromCents(toCents(amount.text))
      continue
    }
    if (first.text === 'Saldo' && line.items[1]?.text === 'Anterior' && before && before.items[0].x < 60 && !section) {
      points.plan = clean(before.items.filter((item) => item.x < 270).map((item) => item.text).join(' '))
      continue
    }

    const heading = SECTIONS.find(([pattern]) => pattern.test(clean(text)))
    if (heading) {
      section = heading[1]
      card = cardholder = undefined
      columns = []
      pendingConcept = undefined
      continue
    }
    if (/^SALDO AL CORTE POR RUBRO/.test(text) || /^ASPECTOS DESTACADOS/.test(text)) {
      section = undefined
      continue
    }
    if (!section) continue

    // Column heads: the `colones` / `US$` row under `Monto en` (payments print four: transaction and interest per currency).
    const heads = line.items.filter((item) => /^(?:colones|en US\$|US\$)$/i.test(item.text))
    if (heads.length >= 2) {
      columns = heads.map(rightEdge)
      continue
    }

    const mask = CARD_MASK.exec(first.text)
    if (mask) {
      card = mask[1]
      cardholder = clean(line.items.slice(1).map((item) => item.text).join(' ')) || undefined
      principalCard ??= card
      continue
    }

    if (/^Total pagos recibidos/i.test(text)) {
      printed.payments = negate(byCurrency(amountItems(line.items)))
      continue
    }
    if (/^Total de compras del periodo/i.test(text)) {
      const dates = line.items.map((item) => longDate(item.text)).filter((date) => date !== undefined)
      periodStart ??= dates[0]
      printed.purchases = byCurrency(amountItems(line.items))
      continue
    }
    if (/^Total/i.test(text) || columns.length === 0) continue

    const amounts = amountItems(line.items)
    if (section === 'interest') {
      if (amounts.length === 0) {
        pendingConcept = clean(text)
        continue
      }
      const label = amounts.length === line.items.length ? pendingConcept : clean(line.items.filter((item) => !amounts.some((amount) => amount.x === item.x)).map((item) => item.text).join(' '))
      pendingConcept = undefined
      if (!label) continue
      for (const item of amounts) {
        const cents = toCents(item.text)
        if (cents === 0) continue
        push({
          date: '',
          description: label,
          currency: currencyOf(item),
          amount: fromCents(Math.abs(cents)),
          direction: cents > 0 ? 'out' : 'in',
          kind: 'interest',
          interestConcept: interestConcept(label),
        })
      }
      continue
    }

    const date = longDate(first.text)
    if (!date || amounts.length === 0) continue
    const words = line.items.slice(1).filter((item) => !amounts.some((amount) => amount.x === item.x) && item.text !== '-')
    const [concept, ...place] = words
    const description = clean(concept?.text ?? '')
    const holderFields = card || cardholder ? { ...(card ? { card } : {}), ...(cardholder ? { cardholder } : {}) } : {}

    if (section === 'payments') {
      const sums = byCurrency(amounts)
      for (const currency of ['CRC', 'USD'] as const) {
        const cents = -sums[currency]
        if (cents === 0) continue
        read.payments[currency] += cents
        push({
          date,
          description,
          currency,
          amount: fromCents(Math.abs(cents)),
          direction: cents > 0 ? 'in' : 'out',
          kind: /PUNTOS|REDENCI/i.test(description) ? 'points-redemption' : 'card-payment',
        })
      }
      continue
    }

    for (const item of amounts) {
      const cents = toCents(item.text)
      if (cents === 0) continue
      const currency = currencyOf(item)
      if (section === 'purchases') read.purchases[currency] += cents
      const kind = movementKind(section, description, cents)
      push({
        date,
        description,
        ...(place.length > 0 ? { place: clean(place.map((part) => part.text).join(' ')) } : {}),
        currency,
        amount: fromCents(Math.abs(cents)),
        direction: cents < 0 ? 'in' : 'out',
        kind,
        ...holderFields,
        ...(kind === 'fee' ? { feeConcept: feeConcept(description) } : {}),
      })
    }
  }

  if (!statementDate || !accountDigits) throw new Error('Promerica statement without a cut date or account number')
  const account: Account = {
    id: `cc:promerica:${accountDigits}`,
    kind: 'credit-card',
    label: `${brand ?? 'TARJETA'} ···${principalCard ?? accountDigits}`,
    ...(brand ? { brand } : {}),
    ...(principalCard ? { principalCard } : {}),
  }
  const transactions = rows.map((row) => ({ ...row, accountId: account.id, date: row.date || statementDate }))
  const controls: ControlTotal[] = []
  for (const label of ['purchases', 'payments'] as const) {
    const totals = printed[label]
    if (!totals) continue
    for (const currency of ['CRC', 'USD'] as const) {
      controls.push({ accountId: account.id, label, currency, expected: fromCents(totals[currency]), actual: fromCents(read[label][currency]) })
    }
  }
  const loyalty: LoyaltyPeriod[] =
    points.plan && points.balance !== undefined ? [{ accountId: account.id, plan: points.plan, balance: points.balance, lateDeduction: 0 }] : []

  return {
    fileName,
    bank: 'promerica',
    kind: 'credit-card',
    statementDate,
    periodStart,
    holderName,
    accounts: [account],
    transactions,
    controls,
    loyalty,
  }
}

function negate(sums: Record<Currency, number>): Record<Currency, number> {
  return { CRC: -sums.CRC, USD: -sums.USD }
}

function movementKind(section: Section, description: string, cents: number): TransactionKind {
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
