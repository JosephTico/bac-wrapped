import type { Extraction, ExtractedRow, ExtractedStatement } from '../../ai/extract-contract'
import { isOrganisation, plainText } from '../../domain/counterparty'
import { writtenMemo } from '../../domain/memos'
import type { Account, BankId, ControlTotal, ParsedStatement, Transaction } from '../../domain/types'
import { feeConcept } from '../fees'
import { interestConcept } from '../interest'
import { checkAnswer, lastDigits, type Check, type CheckedRow } from './checks'

/**
 * A printed bank name that is one of the known banks. `Banco de Costa Rica`
 * is BCR; `Banco Nacional de Costa Rica` is BN, so BN is tried first.
 */
const KNOWN_BANKS: [RegExp, BankId][] = [
  [/\bBANCO NACIONAL\b|\bBNCR\b|^BN\b/, 'bn'],
  [/\bBAC\b|CREDOMATIC/, 'bac'],
  [/\bBANCO DE COSTA RICA\b|^BCR\b|\bBCR\b/, 'bcr'],
  [/PROMERICA/, 'promerica'],
  [/DAVIBANK|SCOTIA/, 'davibank'],
  [/DAVIVIENDA/, 'davivienda'],
  [/CREDISIMAN/, 'credisiman'],
]

export function bankOf(printed: string): BankId {
  const name = plainText(printed)
  return KNOWN_BANKS.find(([pattern]) => pattern.test(name))?.[1] ?? 'other'
}

/** Kinds a counterparty is kept on: the rows where the other side is a person or a company. */
const PARTY_KINDS = new Set<ExtractedRow['kind']>(['transfer', 'sinpe-movil', 'payroll'])

/**
 * Turns an answer into statements. Accounts have no IBAN here, so ids are
 * `bank:<bank>:<last4>` and `cc:<bank>:<last4>`; an unknown bank adds its
 * printed name (`bank:other:banco-ejemplo:4821`) so two unknown banks never
 * share an id. Returns no statement for an answer that is not one: kind
 * `other`, or no rows and no printed figure.
 */
export function mapExtraction(extraction: Extraction, fileName: string): ParsedStatement[] {
  const kept = extraction.statements
    .filter(
      (statement) =>
        statement.statement_kind !== 'other' &&
        (statement.rows.length > 0 || statement.balances.some((balance) => [balance.opening_balance, balance.closing_balance, balance.total_out, balance.total_in].some((value) => value !== null))),
    )
    .map((statement) => ({ ...statement, rows: purchaseDates(statement.statement_kind === 'credit-card' ? mergeSplitPayments(statement.rows) : statement.rows) }))
  const dropped = extraction.dropped.rows + extraction.dropped.balances + extraction.dropped.statements
  const checks = checkAnswer(kept, dropped)
  return kept.map((statement, index) => toStatement(statement, checks[index], fileName))
}

const sameCard = (a: ExtractedRow, b: ExtractedRow) => lastDigits(a.card_last_digits) === lastDigits(b.card_last_digits) && lastDigits(a.account_last_digits) === lastDigits(b.account_last_digits)

/**
 * The card layout BAC, Promerica, Davibank and Davivienda share prints a
 * payment split into a principal column and an interest column; models return
 * the principal as the payment and the interest part as the next row. The
 * parsers record one payment for the sum, and so does this: a payment followed
 * at once by an interest credit of the same date, currency and card becomes
 * one payment. An interest reversal from the interest section is dated on the
 * cut and does not follow the payment, so it stays.
 *
 * Davivienda also prints last period's interest reversal in the payments
 * table, right after the payment and on another date, and again later in the
 * interest section; its parser keeps only the second. So an interest credit
 * that follows a payment and is repeated by a later interest credit of the
 * reading (same amount, currency and card) is dropped.
 */
export function mergeSplitPayments(rows: readonly ExtractedRow[]): CheckedRow[] {
  const merged: CheckedRow[] = []
  for (const [index, row] of rows.entries()) {
    const payment = merged.at(-1)
    const follows =
      payment?.kind === 'card-payment' && payment.direction === 'in' && row.kind === 'interest' && row.direction === 'in' && row.currency === payment.currency && sameCard(row, payment)
    if (follows && row.date === payment.date) {
      const part = Math.round(row.amount * 100) + Math.round((payment.splitInterest ?? 0) * 100)
      merged[merged.length - 1] = { ...payment, amount: (Math.round(payment.amount * 100) + Math.round(row.amount * 100)) / 100, splitInterest: part / 100 }
      continue
    }
    const repeated =
      follows &&
      rows.slice(index + 1).some((later) => later.kind === 'interest' && later.direction === 'in' && later.currency === row.currency && later.amount === row.amount && sameCard(later, row))
    if (!repeated) merged.push(row)
  }
  return merged
}

/** `14-11-26 `: a purchase date printed at the start of a description (day, month, two-digit year). */
const LEADING_DATE = /^(\d{2})[-/](\d{2})[-/](\d{2})\s+/
/** A purchase is posted within days of the day it was made. */
const MAX_POSTING_DAYS = 31

/**
 * A debit-card purchase that prints the day it was made at the start of its
 * description is dated by that day, as the parsers do, and the description
 * loses it. Models date it by the posting column, days later. A description
 * with a `/` after the date is a transfer's `<name>/<memo>` (Banco Nacional),
 * dated by its column even when a model calls it a purchase.
 */
export function purchaseDates(rows: readonly ExtractedRow[]): ExtractedRow[] {
  return rows.map((row) => {
    const lead = LEADING_DATE.exec(row.description)
    if (!lead || (row.kind !== 'purchase' && row.kind !== 'refund')) return row
    const body = row.description.slice(lead[0].length)
    if (body.includes('/')) return row
    const date = `20${lead[3]}-${lead[2]}-${lead[1]}`
    const days = (Date.parse(row.date) - Date.parse(date)) / 86_400_000
    if (!(days >= 0 && days <= MAX_POSTING_DAYS)) return row
    return { ...row, date, description: body }
  })
}

function toStatement(extracted: ExtractedStatement, checks: readonly Check[], fileName: string): ParsedStatement {
  const card = extracted.statement_kind === 'credit-card'
  const kind = card ? 'credit-card' : 'bank-account'
  const bank = bankOf(extracted.bank_name)
  const slug = bank === 'other' ? `${plainText(extracted.bank_name).toLowerCase().replace(/ /g, '-') || 'banco'}:` : ''
  const idOf = (digits: string) => `${card ? 'cc' : 'bank'}:${bank}:${slug}${digits || 'x'}`

  const digitsInBalances = extracted.balances.map((balance) => lastDigits(balance.account_last_digits)).filter(Boolean)
  const fallback = digitsInBalances[0] ?? lastDigits(extracted.rows.find((row) => row.account_last_digits)?.account_last_digits ?? null)
  const accounts = new Map<string, Account>()
  const accountFor = (digits: string) => {
    const id = idOf(digits)
    if (!accounts.has(id)) {
      const currencies = new Set(extracted.balances.filter((balance) => lastDigits(balance.account_last_digits) === digits).map((balance) => balance.currency))
      accounts.set(id, {
        id,
        kind,
        label: `${card ? 'TARJETA' : 'CUENTA'} ···${digits || '····'}`,
        ...(!card && currencies.size === 1 ? { currency: [...currencies][0] } : {}),
      })
    }
    return id
  }
  for (const digits of digitsInBalances) accountFor(digits)

  const transactions: Transaction[] = extracted.rows.map((row, index) => {
    const accountId = accountFor(lastDigits(row.account_last_digits) || fallback)
    const detail = writtenMemo(row.memo?.trim() || undefined)
    const name = row.counterparty ? plainText(row.counterparty) : ''
    const cardDigits = lastDigits(row.card_last_digits)
    return {
      id: `t${index + 1}`,
      accountId,
      date: row.date,
      description: row.description.replace(/\s+/g, ' ').trim(),
      ...(detail ? { detail } : {}),
      ...(row.place?.trim() ? { place: row.place.trim() } : {}),
      ...(PARTY_KINDS.has(row.kind) && /[A-Z]{2}/.test(name) ? { counterparty: { name, organisation: isOrganisation(name) } } : {}),
      currency: row.currency,
      amount: row.amount,
      direction: row.direction,
      kind: row.kind,
      ...(cardDigits && (card || row.kind === 'purchase' || row.kind === 'refund') ? { card: cardDigits } : {}),
      ...(row.kind === 'fee' ? { feeConcept: feeConcept(row.description) } : {}),
      ...(row.kind === 'interest' && card ? { interestConcept: interestConcept(row.description) } : {}),
    }
  })

  const statementAccount = accountFor(fallback)
  const controls: ControlTotal[] = checks.map((check) => ({
    accountId: check.digits ? accountFor(check.digits) : statementAccount,
    label: check.label,
    currency: check.currency,
    expected: check.expected / 100,
    actual: check.actual / 100,
  }))

  return {
    fileName,
    bank,
    bankName: extracted.bank_name.trim(),
    readWithAi: true,
    kind,
    statementDate: extracted.period_end,
    ...(extracted.period_start ? { periodStart: extracted.period_start } : {}),
    ...(extracted.holder?.trim() ? { holderName: extracted.holder.trim() } : {}),
    accounts: [...accounts.values()],
    transactions,
    controls,
  }
}
