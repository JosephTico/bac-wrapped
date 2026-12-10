import { isOrganisation, plainText } from '../domain/counterparty'
import { writtenMemo } from '../domain/memos'
import type { Account, ControlTotal, Currency, ParsedStatement, Transaction } from '../domain/types'
import type { TextLine } from './extract'
import { feeConcept, isBankCharge } from './fees'
import type { StatementFormat } from './format'
import { clean, fromCents, isoDate, toCents } from './text'

/**
 * Banco Nacional account statement (BIRT): a header block of `Label: value`
 * rows (`Número de cuenta`, `Cuenta Cliente`, `Cuenta IBAN`, `Fecha último
 * estado`, `Fecha éste estado`), a table `FECHA | NÚMERO | DESCRIPCIÓN | MONTO
 * | SALDO DIARIO` with day-month dates and the sign after the amount, and a
 * footer `Saldo Anterior | Débitos (Cantidad, Monto) | Créditos (Cantidad,
 * Monto) | Saldo Actual`.
 */
export const bnAccount: StatementFormat = {
  bank: 'bn',
  // The card statement is not supported: only this layout's header and its daily-balance table count.
  detect: (lines) =>
    lines.some((line) => /\bBNCR\b|bncr\.fi\.cr/.test(line.text)) &&
    lines.some((line) => line.text.startsWith('Fecha éste estado:')) &&
    lines.some((line) => isTableHeader(line)),
  // The header's two statement dates print once, on the first page.
  firstPage: (page) => page.some((line) => line.text.startsWith('Fecha último estado:')) && page.some((line) => line.text.startsWith('Fecha éste estado:')),
  parse: (lines, fileName) => [parseBnLines(lines, fileName)],
}

function isTableHeader(line: TextLine): boolean {
  const texts = line.items.map((item) => item.text)
  return ['FECHA', 'NÚMERO', 'DESCRIPCIÓN', 'MONTO', 'SALDO DIARIO'].every((head) => texts.includes(head))
}

const SLASH_DATE = /(\d{2})\/(\d{2})\/(\d{4})/
/** Movement amount: the sign follows it. */
const SIGNED = /^([\d,]*\d?\.\d{2})([+-])$/
const UNSIGNED = /^[\d,]*\d?\.\d{2}$/
/** A purchase or value date printed at the start of a description: `14-11-26 `. */
const LEAD_DATE = /^(\d{2})-(\d{2})-(\d{2})\s+/
/** A Costa Rican phone number (SINPE Móvil key) closing a memo. */
const PHONE = /\s+[24-8]\d{7}$/

function slashDate(text: string): { day: number; month: number; year: number } | undefined {
  const match = SLASH_DATE.exec(text)
  return match ? { day: Number(match[1]), month: Number(match[2]), year: Number(match[3]) } : undefined
}

function valueAfter(line: TextLine, label: string): string | undefined {
  const index = line.items.findIndex((item) => item.text === label)
  return index === -1 ? undefined : clean(line.items.slice(index + 1).filter((item) => item.x < 300).map((item) => item.text).join(' '))
}

export function parseBnLines(lines: TextLine[], fileName: string): ParsedStatement {
  let accountNumber: string | undefined
  let iban: string | undefined
  let currency: Currency | undefined
  let holderName: string | undefined
  let previousCut: ReturnType<typeof slashDate>
  let cut: ReturnType<typeof slashDate>
  let awaitingNumber = false
  let inTable = false
  let footer: number[] | undefined
  let awaitingFooter = false
  const rows: { date: string; reference?: string; text: string; cents: number; balance?: number }[] = []

  for (const line of lines) {
    const text = line.text
    if (awaitingNumber && /^[\d-]{10,}$/.test(line.items[0].text)) {
      accountNumber = line.items[0].text.replace(/\D/g, '')
      awaitingNumber = false
      continue
    }
    if (text.startsWith('Número de cuenta:')) {
      awaitingNumber = true
      continue
    }
    if (!currency && !inTable && /\b(Colones|D[óo]lares)$/.test(line.items[0].text)) {
      currency = /Colones$/.test(line.items[0].text) ? 'CRC' : 'USD'
      continue
    }
    const name = valueAfter(line, 'Nombre:')
    if (name) holderName ??= name
    const ibanText = valueAfter(line, 'Cuenta IBAN:')
    if (ibanText) iban ??= ibanText.replace(/\s/g, '')
    const last = valueAfter(line, 'Fecha último estado:')
    if (last) previousCut ??= slashDate(last)
    const current = valueAfter(line, 'Fecha éste estado:')
    if (current) cut ??= slashDate(current)
    if (name || ibanText || last || current) continue

    if (isTableHeader(line)) {
      inTable = true
      continue
    }
    if (text.startsWith('Saldo Anterior') && text.includes('Saldo Actual')) {
      inTable = false
      awaitingFooter = true
      continue
    }
    if (awaitingFooter) {
      // The row of figures under `Cantidad | Monto | Cantidad | Monto`: opening, debit count and total, credit count and total, closing.
      const figures = line.items.filter((item) => /^[\d,]*\.?\d+$/.test(item.text))
      if (figures.length === 6 && figures.length === line.items.length) {
        footer = figures.map((item) => (UNSIGNED.test(item.text) ? toCents(item.text) : Number(item.text)))
        awaitingFooter = false
      }
      continue
    }
    if (!inTable || !cut) continue

    const dayMonth = /^(\d{2})-(\d{2})$/.exec(line.items[0].text)
    const signed = line.items.find((item) => SIGNED.test(item.text))
    if (!dayMonth || !signed) continue
    const [, amount, sign] = SIGNED.exec(signed.text)!
    const month = Number(dayMonth[2])
    // FECHA has no year: a month after the cut's belongs to the year before (a period across December and January).
    const year = month > cut.month ? cut.year - 1 : cut.year
    const balanceItem = line.items.find((item) => item.x > signed.x && UNSIGNED.test(item.text))
    const middle = line.items.slice(1).filter((item) => item !== signed && item !== balanceItem)
    const reference = /^\d+$/.test(middle[0]?.text ?? '') ? middle.shift()!.text : undefined
    rows.push({
      date: isoDate(year, month, Number(dayMonth[1])),
      reference,
      text: clean(middle.map((item) => item.text).join(' ')),
      cents: (sign === '-' ? -1 : 1) * toCents(amount),
      ...(balanceItem ? { balance: toCents(balanceItem.text) } : {}),
    })
  }

  if (!cut || !iban || !currency) throw new Error('Banco Nacional statement without its cut date, IBAN or currency')
  const accountId = `bank:${iban}`
  const account: Account = {
    id: accountId,
    kind: 'bank-account',
    label: `${iban.slice(0, 4)} ···${iban.slice(-4)}`,
    currency,
    ...(accountNumber ? { accountNumber } : {}),
  }

  const read = { debits: 0, credits: 0 }
  const transactions: Transaction[] = rows.map((row, index) => {
    read[row.cents < 0 ? 'debits' : 'credits'] += Math.abs(row.cents)
    const direction = row.cents < 0 ? 'out' : 'in'
    return {
      id: `t${index + 1}`,
      accountId,
      currency,
      amount: fromCents(Math.abs(row.cents)),
      direction,
      ...(row.reference ? { reference: row.reference } : {}),
      ...describe(row.text, row.date, direction),
    }
  })

  const controls: ControlTotal[] = []
  if (footer) {
    const [opening, , debits, , credits, closing] = footer
    controls.push(
      { accountId, label: 'debits', currency, expected: fromCents(debits), actual: fromCents(read.debits) },
      { accountId, label: 'credits', currency, expected: fromCents(credits), actual: fromCents(read.credits) },
      { accountId, label: 'balance', currency, expected: fromCents(closing), actual: fromCents(opening + read.credits - read.debits) },
    )
    // Every printed daily balance against the running balance; the first day that disagrees is reported.
    let running = opening
    for (const row of rows) {
      running += row.cents
      if (row.balance !== undefined && row.balance !== running) {
        controls.push({ accountId, label: 'balance', currency, expected: fromCents(row.balance), actual: fromCents(running) })
        break
      }
    }
  }

  return {
    fileName,
    bank: 'bn',
    kind: 'bank-account',
    statementDate: isoDate(cut.year, cut.month, cut.day),
    ...(previousCut ? { periodStart: dayAfter(previousCut) } : {}),
    holderName,
    accounts: [account],
    transactions,
    controls,
  }
}

function dayAfter({ year, month, day }: { year: number; month: number; day: number }): string {
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

type Described = Pick<Transaction, 'date' | 'description' | 'kind' | 'detail' | 'place' | 'counterparty' | 'feeConcept'>

const PAYROLL = /QUINCENA|SALARIO|PLANILLA|NOMINA|AGUINALDO/

/** Maps one description (`<origin>/<text>`, or a dated purchase `<dd-mm-yy> <merchant> <country>`) to its kind and parts. */
function describe(printed: string, date: string, direction: Transaction['direction']): Described {
  const lead = LEAD_DATE.exec(printed)
  const body = lead ? printed.slice(lead[0].length) : printed
  const slash = body.indexOf('/')
  const payroll = direction === 'in' && PAYROLL.test(plainText(printed))

  if (slash === -1) {
    // A debit-card purchase: `<dd-mm-yy> <merchant and city> <country>`.
    const country = /\s([A-Z]{2})$/.exec(body)
    if (lead && country) {
      return {
        date: isoDate(2000 + Number(lead[3]), Number(lead[2]), Number(lead[1])),
        description: clean(body.slice(0, -country[0].length)),
        place: country[1],
        kind: direction === 'out' ? 'purchase' : 'refund',
      }
    }
    if (isBankCharge(body)) return { date, description: printed, kind: 'fee', feeConcept: feeConcept(body) }
    return { date, description: printed, kind: payroll ? 'payroll' : 'other' }
  }

  const origin = body.slice(0, slash).trim()
  const rest = body.slice(slash + 1).trim()
  if (origin === 'BNCR') {
    // The bank's own rows: charges, interest, and SINPE Móvil sent from BN's app (`BNCR/<memo> <phone>`).
    if (/^INTERES/i.test(rest)) return { date, description: printed, kind: 'interest' }
    if (/^Cargo\b/i.test(rest) || isBankCharge(rest)) return { date, description: printed, kind: 'fee', feeConcept: feeConcept(rest) }
    if (PHONE.test(` ${rest}`)) return withMemo({ date, description: printed, kind: 'sinpe-movil' }, rest.replace(PHONE, ''))
    return withMemo({ date, description: printed, kind: payroll ? 'payroll' : 'other' }, rest)
  }

  // `<NAME>/<memo>`: a transfer or a SINPE Móvil (a phone number closes the memo); `SIN DESCRIPCION` is no memo.
  const name = plainText(origin)
  const counterparty = /[A-Z]{2}/.test(name) ? { counterparty: { name, organisation: isOrganisation(name) } } : {}
  const kind = payroll ? 'payroll' : PHONE.test(` ${rest}`) ? 'sinpe-movil' : 'transfer'
  return withMemo({ date, description: printed, kind, ...counterparty }, rest.replace(PHONE, '').replace(/\s+\d{6,}-?$/, ''))
}

function withMemo(described: Described, memo: string): Described {
  const detail = writtenMemo(clean(memo))
  return detail ? { ...described, detail } : described
}
