import { isOrganisation, plainText } from '../domain/counterparty'
import { writtenMemo } from '../domain/memos'
import type { Account, CardBrand, ControlTotal, Currency, ParsedStatement, Transaction } from '../domain/types'
import { interestConcept } from './interest'
import { purchaseSectionKind } from './card-rows'
import type { TextItem, TextLine } from './extract'
import { feeConcept, isBankCharge } from './fees'
import type { StatementFormat } from './format'
import { clean, columnEdges, commaToCents, fromCents, isCommaAmount, isoDate, last4, nearestColumn, currencyOfColumn, parseSlashDate } from './text'

/**
 * Davivienda's consolidated "Cuenta Maestra" statement: the customer's credit
 * cards and savings accounts in one PDF. Returns one card statement holding
 * every card and one account statement per savings account, so a second mail
 * that repeats the period (the bank mails some periods on two cut days, with
 * more or fewer account sections) collapses in `mergeStatements`.
 */
const BANK_NAME = 'Banco Davivienda (Costa Rica) S.A.'
const GREETING = 'Sírvase encontrar el resumen de sus cuentas'

const BRANDS: Record<string, CardBrand> = { VISA: 'VISA', MASTERCARD: 'MASTERCARD', AMEX: 'AMEX', 'AMERICAN EXPRESS': 'AMEX' }

const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

const CARD_MASK = /X{4}-X{4}-X{4}-(\d{4})/
const ACCOUNT_HEADING = /^Resumen (.+) \((colones|dólares)\)$/

export function isDaviviendaStatement(lines: TextLine[]): boolean {
  return lines.some((line) => line.text.includes(BANK_NAME)) && lines.some((line) => line.text.startsWith(GREETING))
}

type Sums = Record<Currency, number>
const zero = (): Sums => ({ CRC: 0, USD: 0 })

type CardSection = 'payments' | 'purchases' | 'interest' | 'charges'

interface Card {
  digits: string
  brand?: CardBrand
  owner?: string
  cutDate?: string
  rows: Transaction[]
  read: Record<'purchases' | 'payments', Sums>
  printed: Partial<Record<'purchases' | 'payments', Sums>>
}

interface SavingsRow {
  date: string
  text: string
  reference?: string
  debit: number
  credit: number
}

interface Savings {
  currency: Currency
  number?: string
  iban?: string
  rows: SavingsRow[]
  footer?: { opening: number; debits: number; credits: number; closing: number }
}

export function parseDavivienda(lines: TextLine[], fileName: string): ParsedStatement[] {
  let holderName: string | undefined
  let greetingSeen = false
  let printDate: { month: number; year: number } | undefined
  let cutSentence: { day: number; month: number } | undefined
  let period: { start?: string; end?: string } = {}
  const cards: Card[] = []
  const accounts: Savings[] = []
  let part: 'card' | 'savings' | undefined
  let card: Card | undefined
  let section: CardSection | undefined
  let groupCard: string | undefined
  let paymentColumns: number[] = []
  let amountColumns: number[] = []
  let interestColumns: number[] = []
  let savings: Savings | undefined
  /** [débitos, créditos, balance] of the movement table, and the left edge of `Referencia`. */
  let movementColumns: number[] = []
  let referenceX = Infinity
  /** Labels and right edges of the footer header row, waiting for its amounts row. */
  let footerColumns: { label: string; right: number }[] | undefined
  let counter = 0
  const id = () => `t${++counter}`

  for (const line of lines) {
    const { text, items } = line
    const first = items[0].text

    if (greetingSeen && holderName === undefined) holderName = clean(text)
    if (first === 'Estimado Cliente:') greetingSeen = true
    const printed = /^Fecha: \d{2}\/([a-z]{3})\w*\.\/(\d{4})$/.exec(text)
    if (printed) printDate = { month: monthOf(printed[1]), year: Number(printed[2]) }
    const sentence = /fecha de corte del (\d{1,2}) de (\w+)\./.exec(text)
    if (text.startsWith(GREETING) && sentence) cutSentence = { day: Number(sentence[1]), month: MONTHS[sentence[2].toLowerCase()] ?? 0 }
    const periodMatch = /^Periodo del (\S+) al (\S+)$/.exec(text)
    if (periodMatch) {
      period = { start: parseSlashDate(periodMatch[1]), end: parseSlashDate(periodMatch[2]) }
      continue
    }

    // Credit card part.
    if (first === 'Número de tarjeta' && CARD_MASK.test(items[1]?.text ?? '')) {
      card = { digits: last4(items[1].text), rows: [], read: { purchases: zero(), payments: zero() }, printed: {} }
      cards.push(card)
      part = 'card'
      section = undefined
      continue
    }
    const heading = ACCOUNT_HEADING.exec(text)
    if (heading) {
      savings = { currency: heading[2] === 'colones' ? 'CRC' : 'USD', rows: [] }
      accounts.push(savings)
      part = 'savings'
      continue
    }

    if (part === 'card' && card) {
      if (first === 'Marca de tarjeta') card.brand = BRANDS[(items[1]?.text ?? '').toUpperCase()]
      else if (first === 'Dueño de cuenta') card.owner = items[1] && clean(items[1].text)
      else if (first === 'Fecha de corte') card.cutDate = parseSlashDate(items[1]?.text ?? '')
      else readCardLine(line, card)
      continue
    }
    if (part === 'savings' && savings) readSavingsLine(line, savings)
  }

  function readCardLine(line: TextLine, card: Card): void {
    const { text, items } = line
    if (text.startsWith('Saldos al corte por rubro')) {
      // Consumption per currency (colones, then dólares, each followed by charges). It equals
      // `Total de Compras del periodo`, which a period without purchases leaves out.
      const amounts = items.filter((item) => isCommaAmount(item.text)).map((item) => commaToCents(item.text))
      if (amounts.length === 4) card.printed.purchases ??= { CRC: amounts[0], USD: amounts[2] }
    }
    let heading: CardSection | undefined | null = null
    if (text.startsWith('DETALLE DE PAGOS DEL PERIODO')) heading = 'payments'
    else if (text.startsWith('DETALLE DE COMPRAS DEL PERIODO')) heading = 'purchases'
    else if (text.startsWith('DETALLE DE INTERESES')) heading = 'interest'
    else if (/^DETALLE DE .*CARGOS/.test(text)) heading = 'charges'
    else if (/^(?:DETALLE DE |MOVIMIENTOS DE LA TARJETA|Saldos al corte por rubro)/.test(text)) heading = undefined
    if (heading !== null) {
      // A section repeats its heading after a page break; its open card group carries on.
      if (heading !== section) groupCard = undefined
      section = heading
      return
    }
    if (!section) return

    const transactionEdges = columnEdges(line, 'Transacción')
    const interestEdges = columnEdges(line, 'Intereses')
    if (transactionEdges.length === 2 && interestEdges.length === 2) {
      paymentColumns = [transactionEdges[0], interestEdges[0], transactionEdges[1], interestEdges[1]]
      return
    }
    if (transactionEdges.length === 2) {
      amountColumns = transactionEdges
      return
    }
    const colones = items.find((item) => item.text === 'Interés en Colones')
    const dollars = items.find((item) => item.text === 'Interés en Dólares')
    if (colones && dollars) {
      interestColumns = [colones.x + colones.width, dollars.x + dollars.width]
      return
    }
    readCardRow(line, card, section)
  }

  function readCardRow(line: TextLine, card: Card, section: CardSection): void {
    const { text, items } = line
    const group = /^Tarjeta número: .*?(\d{4})$/.exec(text)
    if (group) {
      groupCard = group[1]
      return
    }
    const amounts = items.filter((item) => isCommaAmount(item.text))
    if (text.startsWith('Total de Pagos recibidos')) {
      // Payments print negative; received money counts positive.
      card.printed.payments = sumByCurrency(amounts, paymentColumns, -1)
      return
    }
    if (text.startsWith('Total de Compras del periodo')) {
      card.printed.purchases = sumByCurrency(amounts, amountColumns, 1)
      return
    }
    if (text.startsWith('Total')) return

    if (section === 'interest') {
      const description = clean(items.filter((item) => !isCommaAmount(item.text)).map((item) => item.text).join(' '))
      for (const item of amounts) {
        const cents = commaToCents(item.text)
        if (cents === 0) continue
        card.rows.push({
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
      return
    }

    const date = parseSlashDate(items[0].text)
    if (!date) return
    const words = items.slice(1).filter((item) => !isCommaAmount(item.text))

    if (section === 'payments') {
      const description = clean(words.map((item) => item.text).join(' '))
      const sums = sumByCurrency(amounts, paymentColumns, -1)
      for (const currency of ['CRC', 'USD'] as const) {
        const cents = sums[currency]
        if (cents === 0) continue
        card.read.payments[currency] += cents
        // The reversal of last period's provisional interest is printed again,
        // with its concept, in `DETALLE DE INTERESES`; reading it here too would count it twice.
        if (description.startsWith('REV. INTERES')) continue
        card.rows.push({
          id: id(),
          accountId: '',
          date,
          description,
          currency,
          amount: fromCents(Math.abs(cents)),
          direction: cents > 0 ? 'in' : 'out',
          kind: 'card-payment',
          card: groupCard,
        })
      }
      return
    }

    // Concept and place are one cell each: `TIENDA INVENTADA (1`, `SAN JOSE, CRI`.
    const [concept, ...placeCells] = words
    const description = clean(concept?.text ?? '')
    const place = clean(placeCells.map((item) => item.text).join(' '))
    for (const item of amounts) {
      const cents = commaToCents(item.text)
      if (cents === 0) continue
      const currency = currencyOfColumn(item, amountColumns)
      if (section === 'purchases') card.read.purchases[currency] += cents
      const fee = section === 'charges'
      card.rows.push({
        id: id(),
        accountId: '',
        date,
        description,
        place: place || undefined,
        currency,
        amount: fromCents(Math.abs(cents)),
        direction: cents < 0 ? 'in' : 'out',
        kind: fee ? 'fee' : purchaseSectionKind(description, cents),
        card: groupCard,
        ...(fee ? { feeConcept: feeConcept(description) } : {}),
      })
    }
  }

  function readSavingsLine(line: TextLine, account: Savings): void {
    const { items } = line
    const first = items[0].text
    if (first === 'Número de cuenta:') account.number = items[1]?.text
    else if (first === 'Cuenta IBAN:') account.iban = items[1]?.text.replace(/\s/g, '')
    else if (items.some((item) => item.text === 'Débitos') && items.some((item) => item.text === 'Balance')) {
      movementColumns = ['Débitos', 'Créditos', 'Balance'].map((label) => {
        const item = items.find((candidate) => candidate.text === label)
        return item ? item.x + item.width : NaN
      })
      referenceX = items.find((item) => item.text === 'Referencia')?.x ?? Infinity
    } else if (first === 'Saldo inicial') {
      footerColumns = items.map((item) => ({ label: item.text, right: item.x + item.width }))
    } else if (footerColumns) {
      const rights = footerColumns.map((column) => column.right)
      const values: Record<string, number> = {}
      for (const item of items.filter((candidate) => isCommaAmount(candidate.text))) {
        values[footerColumns[nearestColumn(item, rights)].label] = commaToCents(item.text)
      }
      account.footer = {
        opening: values['Saldo inicial'] ?? 0,
        debits: values['Débitos'] ?? 0,
        credits: values['Créditos'] ?? 0,
        closing: values['Saldo actual'] ?? 0,
      }
      footerColumns = undefined
      part = undefined
    } else {
      const date = parseSlashDate(first)
      const last = account.rows[account.rows.length - 1]
      if (date) {
        const row: SavingsRow = { date, text: '', debit: 0, credit: 0 }
        const words: string[] = []
        for (const item of items.slice(1)) {
          if (isCommaAmount(item.text)) {
            const column = nearestColumn(item, movementColumns)
            if (column === 0) row.debit += commaToCents(item.text)
            else if (column === 1) row.credit += commaToCents(item.text)
          } else if (item.x >= referenceX - 4) row.reference = item.text
          else words.push(item.text)
        }
        row.text = clean(words.join(' '))
        account.rows.push(row)
      } else if (last && items[0].x < referenceX && !first.startsWith('Saldo actual')) {
        // A concept that does not fit its column carries on below, undated.
        last.text = clean(`${last.text} ${line.text}`)
      }
    }
  }

  const statements: ParsedStatement[] = []
  const cardDate = cards.find((candidate) => candidate.cutDate)?.cutDate
  if (cards.length > 0) {
    if (!cardDate) throw new Error('Davivienda card section without a cut date')
    statements.push(cardStatement(cards, cardDate, period.start, holderName, fileName))
  }
  if (accounts.length > 0) {
    const statementDate = period.end ?? sentenceDate(cutSentence, printDate)
    if (!statementDate) throw new Error('Davivienda statement without a period')
    for (const account of accounts) statements.push(savingsStatement(account, statementDate, period.start, holderName, fileName, id))
  }
  if (statements.length === 0) throw new Error('Davivienda statement without a card or an account')
  return statements
}

function cardStatement(cards: Card[], statementDate: string, periodStart: string | undefined, holderName: string | undefined, fileName: string): ParsedStatement {
  const accounts: Account[] = []
  const transactions: Transaction[] = []
  const controls: ControlTotal[] = []
  for (const card of cards) {
    const account: Account = {
      id: `cc:davivienda:${card.digits}`,
      kind: 'credit-card',
      label: `${card.brand ?? 'TARJETA'} ···${card.digits}`,
      principalCard: card.digits,
      ...(card.brand ? { brand: card.brand } : {}),
    }
    accounts.push(account)
    for (const row of card.rows) {
      row.accountId = account.id
      if (row.date === '') row.date = card.cutDate ?? statementDate
      // The statement prints one name per card, its owner's, beside the card's own fields.
      if (row.card === card.digits && card.owner) row.cardholder = card.owner
      transactions.push(row)
    }
    for (const label of ['purchases', 'payments'] as const) {
      const total = card.printed[label]
      if (!total) continue
      for (const currency of ['CRC', 'USD'] as const) {
        controls.push({ accountId: account.id, label, currency, expected: fromCents(total[currency]), actual: fromCents(card.read[label][currency]) })
      }
    }
  }
  return { fileName, bank: 'davivienda', kind: 'credit-card', statementDate, periodStart, holderName, accounts, transactions, controls }
}

function savingsStatement(
  savings: Savings,
  statementDate: string,
  periodStart: string | undefined,
  holderName: string | undefined,
  fileName: string,
  id: () => string,
): ParsedStatement {
  const { iban, footer, currency } = savings
  if (!iban || !footer) throw new Error('Davivienda savings account without an IBAN or totals')
  const account: Account = {
    id: `bank:${iban}`,
    kind: 'bank-account',
    label: `${iban.slice(0, 4)} ···${iban.slice(-4)}`,
    currency,
    ...(savings.number ? { accountNumber: savings.number } : {}),
  }
  let debits = 0
  let credits = 0
  const transactions: Transaction[] = []
  for (const row of savings.rows) {
    debits += row.debit
    credits += row.credit
    for (const [cents, direction] of [[row.debit, 'out'], [row.credit, 'in']] as const) {
      if (cents === 0) continue
      transactions.push({
        id: id(),
        accountId: account.id,
        date: row.date,
        currency,
        amount: fromCents(Math.abs(cents)),
        direction,
        reference: row.reference,
        ...describe(row.text, direction),
      })
    }
  }
  const controls: ControlTotal[] = [
    { accountId: account.id, label: 'debits', currency, expected: fromCents(footer.debits), actual: fromCents(debits) },
    { accountId: account.id, label: 'credits', currency, expected: fromCents(footer.credits), actual: fromCents(credits) },
    { accountId: account.id, label: 'balance', currency, expected: fromCents(footer.closing), actual: fromCents(footer.opening + credits - debits) },
  ]
  return { fileName, bank: 'davivienda', kind: 'bank-account', statementDate, periodStart, holderName, accounts: [account], transactions, controls }
}

type Described = Pick<Transaction, 'description' | 'kind' | 'detail' | 'counterparty' | 'feeConcept'>

/** Maps a savings concept, continuation rows included, to its kind and parts. */
function describe(full: string, direction: Transaction['direction']): Described {
  const wrapped = /^(.*?)\s*\((.*)\)$/.exec(full)
  const base = wrapped ? wrapped[1] : full
  const inner = wrapped?.[2] ?? ''

  if (/^DR\/CR LINEA SINPE\b/.test(base)) {
    // `(<SINPE reference> - <memo> <SENDER NAME>)`: either part may be missing.
    const free = /^\d+\s*-\s*(.*)$/.exec(inner)?.[1] ?? ''
    const { memo, name } = splitTrailingName(free)
    const detail = writtenMemo(memo)
    return {
      description: full,
      kind: 'transfer',
      ...(detail ? { detail } : {}),
      ...(name ? { counterparty: { name: plainText(name), organisation: isOrganisation(name) } } : {}),
    }
  }
  if (/^PAGO TARJETA CRED\b/.test(base) && direction === 'out') return { description: full, kind: 'card-payment' }
  if (isBankCharge(full)) return { description: full, kind: 'fee', feeConcept: feeConcept(full) }
  if (/\bSINPE M[OÓ]VIL\b/i.test(full)) {
    const detail = writtenMemo(inner)
    return { description: full, kind: 'sinpe-movil', ...(detail ? { detail } : {}) }
  }
  if (/LINEA-TRF|\bTRANSFERENCIA\b/.test(base)) {
    // The memo is printed twice: `(TE 1 TE 1)`.
    const halves = /^(.+) \1$/.exec(inner)
    const memo = writtenMemo(halves ? halves[1] : inner)
    return { description: full, kind: 'transfer', ...(memo ? { detail: memo } : {}) }
  }
  if (/^INTERES/.test(base) && direction === 'in') return { description: full, kind: 'interest' }
  if (direction === 'in' && /QUINCENA|SALARIO|PLANILLA|NOMINA|AGUINALDO/.test(plainText(full))) return { description: full, kind: 'payroll' }
  return { description: full, kind: 'other' }
}

/**
 * The SINPE free text ends with the sender's name in capitals when the paying
 * bank sends it: `pizza ANA MORA SOLIS`. Two or more trailing capitalised
 * words are a name; anything before them is the memo.
 */
function splitTrailingName(text: string): { memo?: string; name?: string } {
  const words = clean(text).split(' ').filter(Boolean)
  let start = words.length
  while (start > 0 && /^[A-ZÁÉÍÓÚÑÜ]{2,}$/.test(words[start - 1])) start--
  if (words.length - start < 2) return { memo: words.join(' ') || undefined }
  return { memo: words.slice(0, start).join(' ') || undefined, name: words.slice(start).join(' ') }
}

function monthOf(abbreviation: string): number {
  return Object.entries(MONTHS).find(([name]) => name.startsWith(abbreviation.toLowerCase()))?.[1] ?? 0
}

/** `fecha de corte del 3 de enero` has no year: the print date gives it, a year earlier when printed in a later year's January. */
function sentenceDate(cut: { day: number; month: number } | undefined, printed: { month: number; year: number } | undefined): string | undefined {
  if (!cut || !printed || !cut.month) return undefined
  return isoDate(cut.month > printed.month ? printed.year - 1 : printed.year, cut.month, cut.day)
}

function sumByCurrency(amounts: TextItem[], columns: number[], sign: 1 | -1): Sums {
  const sums = zero()
  for (const item of amounts) sums[currencyOfColumn(item, columns)] += sign * commaToCents(item.text)
  return sums
}

export const davivienda: StatementFormat = {
  bank: 'davivienda',
  detect: isDaviviendaStatement,
  // The cover letter: the bank's name over its legal id, once per consolidated statement.
  firstPage: (page) => page.some((line) => line.text === BANK_NAME) && page.some((line) => line.text.startsWith('Céd. Jur. Banco:')),
  parse: parseDavivienda,
}
