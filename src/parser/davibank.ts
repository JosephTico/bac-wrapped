import type { Account, CardBrand, ControlTotal, Currency, ParsedStatement, Transaction } from '../domain/types'
import { interestConcept } from './interest'
import { purchaseSectionKind } from './card-rows'
import type { TextItem, TextLine } from './extract'
import { feeConcept } from './fees'
import type { StatementFormat } from './format'
import { clean, columnEdges, fromCents, currencyOfColumn, isAmount, last4, parseSlashDate, toCents } from './text'

/**
 * Davibank credit card statement (Quadient layout). Scotiabank de Costa Rica
 * printed the same layout under its old name; both carry the bank's legal id.
 */
const LEGAL_ID = 'Cédula Juridica 3-101-046536'

/**
 * A vertical strip at the left margin prints the card digits, client number,
 * barcode and cut date one token per row; pdf.js merges those tokens into the
 * rows they share a baseline with. Every real column starts right of this.
 */
const MARGIN = 22

const BRANDS: Record<string, CardBrand> = { VISA: 'VISA', MASTERCARD: 'MASTERCARD', AMEX: 'AMEX', 'AMERICAN EXPRESS': 'AMEX' }

type Section = 'payments' | 'purchases' | 'interest' | 'charges'

/** First match wins; `undefined` closes the movement sections. */
const HEADINGS: [prefix: string, section: Section | undefined][] = [
  ['Detalle de pagos del período', 'payments'],
  ['Detalle de compras del período', 'purchases'],
  ['Detalle de intereses', 'interest'],
  ['Detalle de otros cargos', 'charges'],
  ['Detalle de productos y servicios de elección voluntaria', 'charges'],
  ['Cargos por gestión evidenciable de cobro', 'charges'],
  ['Saldos al Corte por rubro', undefined],
]

const CARD_GROUP = /^Tarjeta: \*+(\d{4})\s*(.*)$/

export function isDavibankCard(lines: TextLine[]): boolean {
  return (
    lines.some((line) => line.text.includes(LEGAL_ID)) &&
    lines.some((line) => line.text.includes('MOVIMIENTOS DE LA TARJETA DE CRÉDITO')) &&
    lines.some((line) => line.text.includes('Detalle de compras del período'))
  )
}

type Sums = Record<Currency, number>
const zero = (): Sums => ({ CRC: 0, USD: 0 })

/** Parses one Davibank (or Scotiabank-branded) card statement: one card account. */
export function parseDavibankCard(rawLines: TextLine[], fileName: string): ParsedStatement[] {
  let digits: string | undefined
  let brand: CardBrand | undefined
  let cutDate: string | undefined
  let periodStart: string | undefined
  let holderName: string | undefined
  let section: Section | undefined
  let card: string | undefined
  /** [colones, interés colones, US$, interés US$]. */
  let paymentColumns: number[] = []
  /** [colones, US$] of the dated tables. */
  let amountColumns: number[] = []
  let interestColumns: number[] = []
  const holders = new Map<string, string>()
  const rows: Transaction[] = []
  const read = { purchases: zero(), payments: zero() }
  const printed: Partial<Record<'purchases' | 'payments', Sums>> = {}
  let counter = 0
  const id = () => `t${++counter}`

  for (const raw of rawLines) {
    const items = raw.items.filter((item) => item.x >= MARGIN)
    if (items.length === 0) continue
    const line: TextLine = { ...raw, items, text: clean(items.map((item) => item.text).join(' ')) }
    const { text } = line

    if (text.startsWith('Número de Cuenta')) {
      digits = last4(items[items.length - 1].text)
      continue
    }
    if (text.startsWith('Fecha de corte')) {
      cutDate = parseSlashDate(items[1]?.text ?? '')
      continue
    }
    if (text.startsWith('Dueño de cuenta')) {
      holderName = items[1] && clean(items[1].text)
      continue
    }
    const brandMatch = new RegExp(`^.+, ${LEGAL_ID}, (.+?)(?: Avisos Importantes)?$`).exec(text)
    if (brandMatch) {
      brand = BRANDS[brandMatch[1].toUpperCase()]
      continue
    }

    const heading = HEADINGS.find(([prefix]) => text.startsWith(prefix))
    if (heading) {
      // A section repeats its heading after a page break; its open card group carries on.
      if (heading[1] !== section) card = undefined
      section = heading[1]
      continue
    }
    if (!section) continue

    const transactionEdges = columnEdges(line, 'Transacciones')
    const interestEdges = columnEdges(line, 'Interés en')
    if (transactionEdges.length === 2 && interestEdges.length === 2) {
      paymentColumns = [transactionEdges[0], interestEdges[0], transactionEdges[1], interestEdges[1]]
      continue
    }
    const colones = items.find((item) => item.text === 'Monto en colones')
    const dollars = items.find((item) => item.text === 'Monto en US$')
    if (colones && dollars) {
      amountColumns = [colones.x + colones.width, dollars.x + dollars.width]
      continue
    }
    const interestColones = items.find((item) => item.text === 'Interés en colones')
    const interestDollars = items.find((item) => item.text === 'Interés en US$')
    if (interestColones && interestDollars) {
      interestColumns = [interestColones.x + interestColones.width, interestDollars.x + interestDollars.width]
      continue
    }

    const group = CARD_GROUP.exec(text)
    if (group) {
      card = group[1]
      const name = clean(group[2])
      if (name.length > (holders.get(card)?.length ?? 0)) holders.set(card, name)
      continue
    }
    if (text.startsWith('NO HUBO')) continue
    if (text.startsWith('Total pagos recibidos')) {
      printed.payments = sumByCurrency(items.filter((item) => isAmount(item.text)), paymentColumns, 1)
      continue
    }
    if (text.startsWith('Total compras del período')) {
      printed.purchases = sumByCurrency(items.filter((item) => isAmount(item.text)), amountColumns, 1)
      periodStart = parseSlashDate(/\((\S+) al /.exec(text)?.[1] ?? '')
      continue
    }
    if (text.startsWith('Total')) continue

    if (section === 'interest') {
      const amounts = items.filter((item) => isAmount(item.text))
      const description = clean(items.filter((item) => !isAmount(item.text)).map((item) => item.text).join(' '))
      for (const item of amounts) {
        const cents = toCents(item.text)
        if (cents === 0) continue
        rows.push({
          id: id(),
          accountId: '',
          date: '',
          description,
          currency: currencyOfColumn(item, interestColumns),
          amount: fromCents(Math.abs(cents)),
          direction: cents > 0 ? 'out' : 'in',
          kind: 'interest',
          interestConcept: interestConcept(description),
        })
      }
      continue
    }

    const date = parseSlashDate(items[0].text)
    if (!date) continue
    const rest = items.slice(1)
    const amounts = rest.filter((item) => isAmount(item.text))
    const words = rest.filter((item) => !isAmount(item.text))

    if (section === 'payments') {
      // Credits print in parentheses: `(1,500.00)` is a payment received.
      const sums = sumByCurrency(amounts, paymentColumns, -1)
      const description = clean(words.map((item) => item.text).join(' '))
      for (const currency of ['CRC', 'USD'] as const) {
        const cents = sums[currency]
        if (cents === 0) continue
        read.payments[currency] += cents
        rows.push({
          id: id(),
          accountId: '',
          date,
          description,
          currency,
          amount: fromCents(Math.abs(cents)),
          direction: cents > 0 ? 'in' : 'out',
          kind: 'card-payment',
          card,
        })
      }
      continue
    }

    // Concept and place are one cell each: `CAFE INVENTADO`, `SAN JOSE / CR`.
    const [concept, ...placeCells] = words
    const description = clean(concept?.text ?? '')
    const place = clean(placeCells.map((item) => item.text).join(' '))
    for (const item of amounts) {
      const cents = toCents(item.text)
      if (cents === 0) continue
      const currency = currencyOfColumn(item, amountColumns)
      if (section === 'purchases') read.purchases[currency] += cents
      const fee = section === 'charges'
      rows.push({
        id: id(),
        accountId: '',
        date,
        description,
        place: place || undefined,
        currency,
        amount: fromCents(Math.abs(cents)),
        direction: cents < 0 ? 'in' : 'out',
        kind: fee ? 'fee' : purchaseSectionKind(description, cents),
        card,
        ...(fee ? { feeConcept: feeConcept(description) } : {}),
      })
    }
  }

  if (!cutDate) throw new Error('Davibank card statement without a cut date')
  if (!digits) throw new Error('Davibank card statement without an account number')

  const account: Account = {
    id: `cc:davibank:${digits}`,
    kind: 'credit-card',
    label: `${brand ?? 'TARJETA'} ···${digits}`,
    principalCard: digits,
    ...(brand ? { brand } : {}),
  }
  for (const row of rows) {
    row.accountId = account.id
    if (row.date === '') row.date = cutDate
    const cardholder = row.card && holders.get(row.card)
    if (cardholder) row.cardholder = cardholder
  }
  const controls: ControlTotal[] = []
  for (const label of ['purchases', 'payments'] as const) {
    const total = printed[label]
    if (!total) continue
    for (const currency of ['CRC', 'USD'] as const) {
      controls.push({ accountId: account.id, label, currency, expected: fromCents(total[currency]), actual: fromCents(read[label][currency]) })
    }
  }

  return [{ fileName, bank: 'davibank', kind: 'credit-card', statementDate: cutDate, periodStart, holderName, accounts: [account], transactions: rows, controls }]
}

function sumByCurrency(amounts: TextItem[], columns: number[], sign: 1 | -1): Sums {
  const sums = zero()
  for (const item of amounts) sums[currencyOfColumn(item, columns)] += sign * toCents(item.text)
  return sums
}

export const davibankCard: StatementFormat = {
  bank: 'davibank',
  detect: isDavibankCard,
  // Every page prints its own counter (`Pag. 2/4`) under the bank's legal id.
  firstPage: (page) => page.some((line) => /^Pag\. 1\/\d+$/.test(line.text)) && page.some((line) => line.text.includes(LEGAL_ID)),
  parse: parseDavibankCard,
}
