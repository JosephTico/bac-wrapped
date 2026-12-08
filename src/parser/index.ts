import { StatementError } from '../domain/types'
import type { Account, ParsedStatement, StatementSet, Transaction } from '../domain/types'
import { isBankStatement, parseBankLines } from './bank'
import { isCardStatement, parseCardLines } from './card'
import { extractLines } from './extract'
import type { TextLine } from './extract'

export { excludeCardholders, listCardholders } from './cardholders'

/** Reads one BAC statement PDF. Rejects with `StatementError`. */
export async function parseStatement(file: File): Promise<ParsedStatement> {
  const data = await file.arrayBuffer()
  if (!startsWithPdfMagic(data)) throw new StatementError('not-pdf', file.name)

  let lines: TextLine[]
  try {
    lines = await extractLines(data)
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    throw new StatementError(name === 'PasswordException' ? 'password-protected' : 'not-pdf', file.name)
  }
  if (lines.length === 0) throw new StatementError('no-text', file.name)

  const parse = isCardStatement(lines) ? parseCardLines : isBankStatement(lines) ? parseBankLines : undefined
  if (!parse) throw new StatementError('unrecognized', file.name)
  try {
    const statement = parse(lines, file.name)
    if (statement.accounts.length === 0) throw new StatementError('unrecognized', file.name)
    return statement
  } catch (error) {
    if (error instanceof StatementError) throw error
    throw new StatementError('unrecognized', file.name)
  }
}

/** PDF readers accept the `%PDF-` header anywhere in the first 1024 bytes. */
function startsWithPdfMagic(data: ArrayBuffer): boolean {
  const head = new TextDecoder('latin1').decode(new Uint8Array(data, 0, Math.min(1024, data.byteLength)))
  return head.includes('%PDF-')
}

/**
 * Drops statements loaded twice, unions accounts (later statements win, so a
 * card keeps its newest label) and returns every transaction sorted by date
 * with ids unique across the set.
 */
export function mergeStatements(statements: ParsedStatement[]): StatementSet {
  const seen = new Set<string>()
  const unique = statements.filter((statement) => {
    const key = [statement.kind, statement.statementDate, ...statement.accounts.map((account) => account.id).sort()].join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  const accounts = new Map<string, Account>()
  for (const statement of [...unique].sort((a, b) => a.statementDate.localeCompare(b.statementDate))) {
    for (const account of statement.accounts) accounts.set(account.id, { ...accounts.get(account.id), ...account })
  }

  const transactions: Transaction[] = unique
    .flatMap((statement, index) => statement.transactions.map((transaction) => ({ ...transaction, id: `s${index}-${transaction.id}` })))
    .sort((a, b) => a.date.localeCompare(b.date))

  return { statements: unique, accounts: [...accounts.values()], transactions }
}
