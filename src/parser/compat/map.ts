import type { Extraction, ExtractedRow, ExtractedStatement } from '../../ai/extract-contract'
import { isOrganisation, plainText } from '../../domain/counterparty'
import { writtenMemo } from '../../domain/memos'
import type { Account, BankId, ControlTotal, ParsedStatement, Transaction } from '../../domain/types'
import { feeConcept } from '../fees'
import { interestConcept } from '../interest'
import { checkAnswer, lastDigits, type Check } from './checks'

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
  const kept = extraction.statements.filter(
    (statement) =>
      statement.statement_kind !== 'other' &&
      (statement.rows.length > 0 || statement.balances.some((balance) => [balance.opening_balance, balance.closing_balance, balance.total_out, balance.total_in].some((value) => value !== null))),
  )
  const dropped = extraction.dropped.rows + extraction.dropped.balances + extraction.dropped.statements
  const checks = checkAnswer(kept, dropped)
  return kept.map((statement, index) => toStatement(statement, checks[index], fileName))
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
