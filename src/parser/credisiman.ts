import type { Account, CardBrand, LoyaltyPeriod, ParsedStatement, Transaction } from '../domain/types'
import { purchaseSectionKind } from './card-rows'
import type { TextItem, TextLine } from './extract'
import { plain } from './fees'
import type { StatementFormat } from './format'
import { cardControls, headerValue, longDate, readCardMovements, type CardLayout } from './sugef-card'
import { clean, fromCents, isAmount, rightEdge, toCents } from './text'

/**
 * Credisiman credit card statement (JasperReports): one account per file, a
 * `DATOS GENERALES` block of `Label  value` rows (`Banco  Credisiman S.A.`),
 * then the regulator's common movements layout (`sugef-card.ts`). Its payments
 * section also holds reversals and other credits; a row's concept, city and
 * country print as one text (`MERCHANT CITY CR`); an interest concept prints
 * just below its amounts. The points box (`Saldo inicial`, `Débitos`,
 * `Créditos`, `Total`) sits under the programme's name.
 */
export const credisimanCard: StatementFormat = {
  bank: 'credisiman',
  detect: (lines) =>
    lines.some((line) => line.items[0].text === 'Banco' && /\bCredisiman\b/i.test(line.text)) &&
    lines.some((line) => /MOVIMIENTOS DE LA TARJETA DE CR[ÉE]DITO/.test(line.text)),
  // The front block `DATOS GENERALES`, whose first row names the bank.
  firstPage: (page) => page.some((line) => line.text.startsWith('DATOS GENERALES')) && page.some((line) => line.items[0].text === 'Banco' && /\bCredisiman\b/i.test(line.text)),
  parse: (lines, fileName) => [parseCredisimanLines(lines, fileName)],
}

const BRANDS: [RegExp, CardBrand][] = [
  [/\bVISA\b/, 'VISA'],
  [/\bMASTERCARD\b|\bMC\b/, 'MASTERCARD'],
  [/\bAMEX\b|\bAMERICAN EXPRESS\b/, 'AMEX'],
]
/** `***********12345  NAME`: the card's last digits and the cardholder heading its rows. */
const CARD_MASK = /^\*{4,}\d*(\d{4})$/
/** A value of the `Moneda` column of the charges sections. */
const CURRENCY_WORD = /^(?:CRC|USD|COLONES|D[OÓ]LARES|US\$)$/i
/** The country code a row ends with (`… SAN JOSE CR`). */
const COUNTRY = /\s([A-Z]{2})$/
/** A payment concept repeats its amount after a semicolon: `Gracias por su Pago; 1,234.56`. */
const REPEATED_AMOUNT = /;\s*-?[\d,]*\d\.\d{2}$/
/** The bank's own wrapper before an online merchant (`COMPRA INTERNET NETFLIX.COM`); the only form seen so far. */
const WRAPPER = /^COMPRA\s+INTERNET\s+(?=\S)/i
/** The `DATOS GENERALES` values start a little right of their labels; the notices column starts further right. */
const VALUE_LIMIT = 700

const LAYOUT: CardLayout = {
  sections: [
    [/^Detalle de pagos, reversiones y movimientos de cr[ée]dito/i, 'payments'],
    [/^Detalle de compras del per[ií]odo/i, 'purchases'],
    [/^Detalle de intereses/i, 'interest'],
    [/^Detalle de otros cargos/i, 'other-charges'],
    [/de productos y servicios de elecci[oó]n voluntaria$/i, 'voluntary'],
    [/^Cargos por gesti[oó]n evidenciable de cobro/i, 'collection'],
  ],
  ends: [/^Saldo al corte por rubro/i, /^OTRAS L[IÍ]NEAS DE FINANCIAMIENTO/i, /^ASPECTOS DESTACADOS/i],
  cardGroup: (line) => {
    const mask = CARD_MASK.exec(line.items[0].text)
    if (!mask) return undefined
    return { card: mask[1], cardholder: clean(line.items.slice(1).map((item) => item.text).join(' ')) || undefined }
  },
  paymentsTotal: /^Total de cr[ée]ditos recibidos/i,
  purchasesTotal: /^Total de compras del per[ií]odo/i,
  paymentKind: (description) => {
    const text = plain(description)
    if (/PUNTOS|REDENCION|CANJE/.test(text)) return 'points-redemption'
    if (/\bPAGO\b|\bABONO\b/.test(text)) return 'card-payment'
    return purchaseSectionKind(description, -1)
  },
  describe: (words: TextItem[]) => {
    const text = clean(words.filter((item) => !CURRENCY_WORD.test(item.text)).map((item) => item.text).join(' '))
      .replace(REPEATED_AMOUNT, '')
      .replace(WRAPPER, '')
    const country = COUNTRY.exec(text)
    return country ? { description: text.slice(0, country.index).trim(), place: country[1] } : { description: text }
  },
  interestConcept: 'below',
}

export function parseCredisimanLines(lines: TextLine[], fileName: string): ParsedStatement {
  let accountDigits: string | undefined
  let brand: CardBrand | undefined
  let holderName: string | undefined
  let statementDate: string | undefined
  const points: { plan?: string; balance?: number } = {}
  /** The right edge of the points box's `Total` head, once its head row is read. */
  let pointsTotal: number | undefined

  lines.forEach((line, index) => {
    const number = headerValue(line, 'Número de cuenta', VALUE_LIMIT)
    if (number) accountDigits ??= /(\d{4})$/.exec(number)?.[1]
    const product = headerValue(line, 'Tipo de tarjeta', VALUE_LIMIT)
    if (product) brand ??= BRANDS.find(([pattern]) => pattern.test(plain(product)))?.[1]
    holderName ??= headerValue(line, 'Dueño de la cuenta', VALUE_LIMIT)
    const cut = headerValue(line, 'Fecha de corte', VALUE_LIMIT)
    if (cut) statementDate ??= longDate(cut)

    const heads = line.items.map((item) => clean(item.text))
    if (heads.join('|') === 'Saldo inicial|Débitos|Créditos|Total') {
      const plan = lines[index - 1]
      if (plan && !plan.items.some((item) => isAmount(item.text))) points.plan = clean(plan.text)
      pointsTotal = rightEdge(line.items[3])
      return
    }
    if (pointsTotal !== undefined) {
      const edge = pointsTotal
      const amounts = line.items.filter((item) => isAmount(item.text))
      const total = amounts.sort((a, b) => Math.abs(rightEdge(a) - edge) - Math.abs(rightEdge(b) - edge))[0]
      if (total) points.balance = fromCents(toCents(total.text))
      pointsTotal = undefined
    }
  })

  if (!statementDate || !accountDigits) throw new Error('Credisiman statement without a cut date or account number')
  const movements = readCardMovements(lines, LAYOUT)
  const account: Account = {
    id: `cc:credisiman:${accountDigits}`,
    kind: 'credit-card',
    label: `${brand ?? 'TARJETA'} ···${movements.principalCard ?? accountDigits}`,
    ...(brand ? { brand } : {}),
    ...(movements.principalCard ? { principalCard: movements.principalCard } : {}),
    ...(points.plan ? { loyaltyPlan: points.plan } : {}),
  }
  const date = statementDate
  const transactions: Transaction[] = movements.rows.map((row, index) => ({ ...row, id: `t${index + 1}`, accountId: account.id, date: row.date || date }))
  const loyalty: LoyaltyPeriod[] =
    points.plan && points.balance !== undefined ? [{ accountId: account.id, plan: points.plan, balance: points.balance, lateDeduction: 0 }] : []

  return {
    fileName,
    bank: 'credisiman',
    kind: 'credit-card',
    statementDate,
    periodStart: movements.periodStart,
    holderName,
    accounts: [account],
    transactions,
    controls: cardControls(account.id, movements, ['purchases', 'payments', 'interest', 'charges']),
    loyalty,
  }
}
