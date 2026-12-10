import type { Account, CardBrand, LoyaltyPeriod, ParsedStatement, Transaction } from '../domain/types'
import type { TextLine } from './extract'
import type { StatementFormat } from './format'
import { cardControls, headerValue, longDate, readCardMovements, type CardLayout } from './sugef-card'
import { clean, fromCents, isAmount, toCents } from './text'

/**
 * Banco Promerica credit card statement (Oracle Reports): one account per
 * file, a front block of `Label  value` rows, then the regulator's common
 * movements layout (`sugef-card.ts`) with sections headed `Detalle de pagos del
 * periodo`, `Detalle de compras del periodo` (rows grouped under
 * `XXXX-XXXX-XXXX-1234  NAME`), and so on. Concept and place print in columns of
 * their own; an interest concept prints on the row above its amounts.
 */
export const promericaCard: StatementFormat = {
  bank: 'promerica',
  detect: (lines) =>
    lines.some((line) => line.text.includes('Banco Promerica de Costa Rica')) &&
    lines.some((line) => /MOVIMIENTOS DE LA TARJETA DE CR[ÉE]DITO/.test(line.text)),
  // The front block: the bank's name over the account's `Label  value` rows.
  firstPage: (page) => page.some((line) => line.text.startsWith('Banco Promerica de Costa Rica')) && page.some((line) => /^Fecha de Corte\b/.test(line.text)),
  parse: (lines, fileName) => [parsePromericaLines(lines, fileName)],
}

const BRANDS: Record<string, CardBrand> = { MC: 'MASTERCARD', MASTERCARD: 'MASTERCARD', VISA: 'VISA', AMEX: 'AMEX', 'AMERICAN EXPRESS': 'AMEX' }
const CARD_MASK = /^X{4}-X{4}-X{4}-(\d{4})?$/

const LAYOUT: CardLayout = {
  sections: [
    [/^Detalle de pagos del periodo/i, 'payments'],
    [/^Detalle de compras del periodo/i, 'purchases'],
    [/^Detalle de intereses/i, 'interest'],
    [/^Detalle de otros cargos/i, 'other-charges'],
    [/^Detalle de productos y servicios de elecci[oó]n voluntaria/i, 'voluntary'],
    [/^Cargos por gesti[oó]n evidenciable de cobro/i, 'collection'],
  ],
  ends: [/^SALDO AL CORTE POR RUBRO/, /^ASPECTOS DESTACADOS/],
  cardGroup: (line) => {
    const mask = CARD_MASK.exec(line.items[0].text)
    if (!mask) return undefined
    return { card: mask[1], cardholder: clean(line.items.slice(1).map((item) => item.text).join(' ')) || undefined }
  },
  paymentsTotal: /^Total pagos recibidos/i,
  purchasesTotal: /^Total de compras del periodo/i,
  paymentKind: (description) => (/PUNTOS|REDENCI/i.test(description) ? 'points-redemption' : 'card-payment'),
  describe: ([concept, ...place]) => ({
    description: clean(concept?.text ?? ''),
    ...(place.length > 0 ? { place: clean(place.map((part) => part.text).join(' ')) } : {}),
  }),
  interestConcept: 'above',
}

export function parsePromericaLines(lines: TextLine[], fileName: string): ParsedStatement {
  let accountDigits: string | undefined
  let brand: CardBrand | undefined
  let holderName: string | undefined
  let statementDate: string | undefined
  let inMovements = false
  const points: { plan?: string; balance?: number } = {}
  let previous: TextLine | undefined

  for (const line of lines) {
    const before = previous
    previous = line
    const first = line.items[0]
    if (LAYOUT.sections.some(([pattern]) => pattern.test(clean(line.text)))) inMovements = true
    else if (LAYOUT.ends.some((pattern) => pattern.test(clean(line.text)))) inMovements = false

    // `XXXXX1234`: the masked account number, printed a little off the `Número de Cuenta` row.
    const masked = line.page === 1 ? line.items.map((item) => /^X{3,}(\d{4})$/.exec(item.text)?.[1]).find(Boolean) : undefined
    if (masked) accountDigits ??= masked
    else if (!brand && line.page === 1 && BRANDS[first.text]) brand = BRANDS[first.text]
    holderName ??= headerValue(line, 'Dueño de la cuenta', 320)
    const cut = headerValue(line, 'Fecha de Corte', 320)
    if (cut) statementDate ??= longDate(cut)
    // Points box: `Saldo Anterior`, `Débitos`, `Créditos`, `Saldo_Actual`, under the plan's name.
    if (/^Saldo_?Actual$/.test(first.text)) {
      const amount = line.items.find((item) => isAmount(item.text))
      if (amount) points.balance = fromCents(toCents(amount.text))
    } else if (first.text === 'Saldo' && line.items[1]?.text === 'Anterior' && before && before.items[0].x < 60 && !inMovements) {
      points.plan = clean(before.items.filter((item) => item.x < 270).map((item) => item.text).join(' '))
    }
  }

  if (!statementDate || !accountDigits) throw new Error('Promerica statement without a cut date or account number')
  const movements = readCardMovements(lines, LAYOUT)
  const account: Account = {
    id: `cc:promerica:${accountDigits}`,
    kind: 'credit-card',
    label: `${brand ?? 'TARJETA'} ···${movements.principalCard ?? accountDigits}`,
    ...(brand ? { brand } : {}),
    ...(movements.principalCard ? { principalCard: movements.principalCard } : {}),
  }
  const date = statementDate
  const transactions: Transaction[] = movements.rows.map((row, index) => ({ ...row, id: `t${index + 1}`, accountId: account.id, date: row.date || date }))
  const loyalty: LoyaltyPeriod[] =
    points.plan && points.balance !== undefined ? [{ accountId: account.id, plan: points.plan, balance: points.balance, lateDeduction: 0 }] : []

  return {
    fileName,
    bank: 'promerica',
    kind: 'credit-card',
    statementDate,
    periodStart: movements.periodStart,
    holderName,
    accounts: [account],
    transactions,
    controls: cardControls(account.id, movements, ['purchases', 'payments']),
    loyalty,
  }
}
