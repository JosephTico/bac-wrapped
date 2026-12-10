import { writtenMemo } from '../domain/memos'
import { feeConcept, isBankCharge } from './fees'
import { isOrganisation, plainText } from '../domain/counterparty'
import type { Account, ControlTotal, Counterparty, Currency, ParsedStatement, Transaction, TransactionKind } from '../domain/types'
import type { TextLine } from './extract'
import type { StatementFormat } from './format'
import { clean, columnEdges, fromCents, isAmount, isoDate, monthNumber, nearestColumn, toCents, valueAfter } from './text'

const ROW_DATE = /^([A-Z]{3})\/(\d{2})$/
const CUT_DATE = /^(\d{2})\/([A-Z]{3})\/(\d{2})$/

/** True when the lines look like a BAC bank account statement. */
export function isBankStatement(lines: TextLine[]): boolean {
  return lines.some((line) => line.text.startsWith('Cuenta IBAN:')) &&
    lines.some((line) => line.text.includes('CUADRO RESUMEN'))
}

interface Block {
  account: Account
  /** Printed CUADRO RESUMEN totals in cents. */
  printed?: { debits: number; credits: number }
  read: { debits: number; credits: number }
}

/** Parses a bank account statement holding one or more accounts. */
export function parseBankLines(lines: TextLine[], fileName: string): ParsedStatement {
  const cut = findCutDate(lines)
  if (!cut) throw new Error('bank statement without a cut date')
  const statementDate = isoDate(cut.year, cut.month, cut.day)

  const blocks: Block[] = []
  const transactions: Transaction[] = []
  let block: Block | undefined
  let holderName: string | undefined
  let awaitingSummary = false
  /** [débitos, créditos] right edges. */
  let columns: number[] = []
  let counter = 0

  for (const line of lines) {
    const first = line.items[0]
    if (line.text.startsWith('Nombre:')) {
      holderName ??= clean(valueAfter(line, 'Nombre:') ?? '')
      continue
    }
    if (line.text.startsWith('Cuenta IBAN:')) {
      const iban = clean(valueAfter(line, 'Cuenta IBAN:') ?? '')
      const compact = iban.replace(/\s/g, '')
      block = {
        account: {
          id: `bank:${compact}`,
          kind: 'bank-account',
          label: `${compact.slice(0, 4)} ···${compact.slice(-4)}`,
          // CR IBAN: `CRkk 0bbb` + 14-digit account `0000nnnnnnnnnc`; TEF rows print the 9 `n`.
          accountNumber: compact.slice(12, 21),
        },
        read: { debits: 0, credits: 0 },
      }
      blocks.push(block)
      continue
    }
    if (!block) continue
    if (line.text.startsWith('Moneda:')) {
      const currency = valueAfter(line, 'Moneda:')
      block.account.currency = currency === 'COLONES' ? 'CRC' : 'USD'
      continue
    }
    if (line.text.includes('CUADRO RESUMEN')) {
      awaitingSummary = true
      continue
    }
    if (awaitingSummary) {
      const numbers = line.items.filter((item) => /^\d+$/.test(item.text) || isAmount(item.text))
      if (numbers.length >= 4 && numbers.length === line.items.length) {
        block.printed = { debits: toCents(numbers[1].text), credits: toCents(numbers[3].text) }
        awaitingSummary = false
      }
      continue
    }
    const debitEdges = columnEdges(line, 'DÉBITOS')
    const creditEdges = columnEdges(line, 'CRÉDITOS')
    if (debitEdges.length === 1 && creditEdges.length === 1 && line.text.includes('CONCEPTO')) {
      columns = [debitEdges[0], creditEdges[0]]
      continue
    }

    const date = line.items[1] && ROW_DATE.exec(line.items[1].text)
    if (!date || !first || !/^\d+$/.test(first.text)) continue
    const amounts = line.items.slice(2).filter((item) => isAmount(item.text))
    if (amounts.length !== 1 || !block.account.currency) continue
    const description = clean(line.items.slice(2).filter((item) => !isAmount(item.text)).map((item) => item.text).join(' '))
    const cents = toCents(amounts[0].text)
    const direction = nearestColumn(amounts[0], columns) === 0 ? 'out' : 'in'
    block.read[direction === 'out' ? 'debits' : 'credits'] += cents

    const month = monthNumber(date[1]) ?? 0
    // A row month after the cut month belongs to the year before the cut.
    const year = month > cut.month ? cut.year - 1 : cut.year
    transactions.push({
      id: `t${++counter}`,
      accountId: block.account.id,
      date: isoDate(year, month, Number(date[2])),
      description,
      ...describe(description, direction),
      ...withSender(description),
      currency: block.account.currency,
      amount: fromCents(cents),
      direction,
      reference: first.text,
    })
  }

  const controls: ControlTotal[] = []
  for (const { account, printed, read } of blocks) {
    if (!printed || !account.currency) continue
    const currency: Currency = account.currency
    controls.push(
      { accountId: account.id, label: 'debits', currency, expected: fromCents(printed.debits), actual: fromCents(read.debits) },
      { accountId: account.id, label: 'credits', currency, expected: fromCents(printed.credits), actual: fromCents(read.credits) },
    )
  }

  return {
    fileName,
    bank: 'bac',
    kind: 'bank-account',
    statementDate,
    holderName,
    accounts: blocks.map((entry) => entry.account),
    transactions,
    controls,
  }
}

function findCutDate(lines: TextLine[]): { year: number; month: number; day: number } | undefined {
  for (const line of lines) {
    for (const item of line.items) {
      const match = CUT_DATE.exec(item.text)
      const month = match && monthNumber(match[2])
      if (match && month) return { year: 2000 + Number(match[3]), month, day: Number(match[1]) }
    }
  }
  return undefined
}

/** Free text left once the structural prefix is gone, without the bank's default texts (`Sin_Descripción`, `Transferencia SINPE`). */
function freeText(raw: string): string | undefined {
  return writtenMemo(clean(raw.replace(/_/g, ' ')))
}

type Described = Pick<Transaction, 'kind' | 'detail' | 'counterpartyAccount' | 'feeConcept'>

/** Payroll words, matched upper-case without accents anywhere in a credit's concept. */
const PAYROLL = /QUINCENA|SALARIO|PLANILLA|NOMINA|AGUINALDO/

/** Maps a bank concept to its kind, free text and counterparty account. */
function describe(description: string, direction: Transaction['direction']): Described {
  const rule = RULES.find(([pattern]) => pattern.test(description))
  const described: Described = rule
    ? describePrefixed(description, rule)
    : isBankCharge(description)
      ? { kind: 'fee', feeConcept: feeConcept(description) }
      : { kind: 'other', detail: freeText(description) }
  // SINPE Móvil memos are typed by people ("salario", "quincena") and stay SINPE Móvil.
  if (direction === 'out' || described.kind === 'sinpe-movil') return described
  const plain = description.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
  if (!PAYROLL.test(plain)) return described
  // Without a structural prefix the whole concept is the payroll label, not free text.
  return described.kind === 'other' ? { kind: 'payroll' } : { ...described, kind: 'payroll' }
}

function describePrefixed(description: string, [pattern, kind, withText]: Rule): Described {
  const rest = description.replace(pattern, '')
  if (!withText) return { kind }
  if (/^\d{6,}$/.test(rest.trim())) return { kind, counterpartyAccount: rest.trim() }
  if (kind !== 'sinpe-movil') return { kind, detail: freeText(rest) }
  // Some banks pad the memo with `*`/`_` runs or append `-<sender phone digits>`.
  return { kind, detail: freeText(rest.replace(/[*_\s]+$/, '').replace(/-\d+$/, '')) }
}

/** Incoming transfer prefixes followed by the sender's name. */
const SENDER_PREFIX = /^(?:TEF DE\s*:|SINPE-PIN DE\s*:|DTR SINPE\b|CD SINPE\b)\s*/i

/**
 * Characters left for the sender's name after each prefix: BAC cuts the whole
 * concept at 30 characters (measured on real statements).
 */
const NAME_WIDTH: [RegExp, number][] = [
  [/^TEF DE\s*:\s*/i, 23],
  [/^SINPE-PIN DE\s*:\s*/i, 16],
  [/^DTR SINPE\s*/i, 20],
  [/^CD SINPE\s*/i, 20],
]

/** The start of a company word the column cut off: `… EUROPE PL`. */
const CUT_ORGANISATION_STUB = /^(?:PL|LT|GM)$/

/**
 * The sender an incoming transfer names. When the printed name fills its
 * column and ends in a one- or two-letter token (`ANA MORA SO`), that token
 * is the start of a word the bank cut off and is dropped; a stub that starts
 * a company word (`… EUROPE PL`) still marks an organisation. Unset when the
 * row names an account number instead of a name.
 */
function withSender(description: string): Pick<Transaction, 'counterparty'> {
  if (!SENDER_PREFIX.test(description)) return {}
  const raw = description.replace(SENDER_PREFIX, '')
  const name = plainText(raw).replace(/\s+\d+$/, '')
  if (!/[A-Z]{2}/.test(name)) return {}
  const width = NAME_WIDTH.find(([prefix]) => prefix.test(description))?.[1]
  const stub = width !== undefined && raw.length >= width ? /\s([A-Z]{1,2})$/.exec(name)?.[1] : undefined
  const counterparty: Counterparty = {
    name: stub ? name.slice(0, -stub.length - 1) : name,
    organisation: isOrganisation(name) || (!!stub && CUT_ORGANISATION_STUB.test(stub)),
  }
  return { counterparty }
}

type Rule = [prefix: RegExp, kind: TransactionKind, keepsFreeText: boolean]

/** First match wins, so longer prefixes come first. */
const RULES: Rule[] = [
  [/^SINPE MOVIL\s*/, 'sinpe-movil', true],
  [/^SINPE_Móvil_?/, 'sinpe-movil', true],
  [/^DTR SINPE\s*/, 'transfer', true],
  [/^DTR:\s*/, 'transfer', true],
  [/^TEF A\s*:\s*/, 'transfer', true],
  [/^TEF DE\s*:\s*/, 'transfer', true],
  [/^SINPE-PIN DE:\s*/, 'transfer', true],
  [/^SINPE-PIN\s*/, 'transfer', true],
  [/^CD SINPE\s*/, 'transfer', true],
  [/^PAGO:? (?=\d{4,6}\*+\d{4,5}$)/i, 'card-payment', false],
  [/^INTERESES\b/, 'interest', false],
  [/^RET\. S\/TARJETA\b/, 'cash-withdrawal', false],
]

export const bacAccount: StatementFormat = {
  bank: 'bac',
  detect: isBankStatement,
  // The front page's table of every account the statement holds.
  firstPage: (page) => page.some((line) => line.text === 'RESUMEN DE PRODUCTOS'),
  parse: (lines, fileName) => [parseBankLines(lines, fileName)],
}
