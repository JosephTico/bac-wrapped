import type { ExtractedKind } from '../../ai/extract-contract'
import type { TableStructure } from '../../ai/table'
import type { Account, BankId, ControlTotal, Currency, ParsedStatement, Transaction, TransactionKind } from '../../domain/types'
import { plainText } from '../../domain/counterparty'
import { bankOf } from '../compat/map'
import { last4 } from '../text'
import type { Applied, Movement } from './apply'
import { cellText } from './cells'
import { codeKind, fallbackKind, fitKind, ruleKind, rowParts } from './kinds'
import { descriptionShape } from './sample'

/** What turning a read list into statements needs besides its rows. */
export interface ListContext {
  fileName: string
  structure: TableStructure
  /** A known bank the file's own text names, when the AI names none (`bankOf` on its title cells). */
  printedBank?: string
  /** The AI's kind for each description shape of the sample's examples. */
  exampleKinds: ReadonlyMap<string, ExtractedKind>
  /** `layoutKey` of the list: names its account when the file prints no account number. */
  layoutKey: string
}

/** 32-bit FNV-1a as eight hex digits: a short, stable name for a layout. */
export function shortHash(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0
  return hash.toString(16).padStart(8, '0')
}

/**
 * What identifies a layout when the file prints no account number (contract
 * decision 7): the header's cells, or the columns' roles when there is no header,
 * and the product.
 */
export function layoutKey(rows: readonly (readonly (string | number)[])[], structure: TableStructure): string {
  const header = structure.header_rows.map((index) => (rows[index] ?? []).map((cell) => plainText(cellText(cell))).join('|')).join('/')
  const roles = header || JSON.stringify([structure.date_column, structure.description_columns, structure.amounts, structure.currency_column, structure.balance_column])
  return shortHash(`${structure.product}:${roles}`)
}

/**
 * The kind of one movement: the kind column's code when the structure maps it
 * to a kind (a code mapped to `other` says nothing), else the shared rules on
 * the description and the code, else the AI's kind for the description's
 * shape, else the fallback (contract decision 4).
 */
export function movementKind(movement: Movement, context: ListContext): TransactionKind {
  const { product, kind_codes } = context.structure
  const coded = movement.code ? codeKind(movement.code, kind_codes) : undefined
  const fromCode = coded && coded !== 'other' ? fitKind(coded, movement.direction, product) : undefined
  if (fromCode) return fromCode
  const ruled = ruleKind(movement.description, movement.direction, product) ?? (movement.code ? ruleKind(movement.code, movement.direction, product) : undefined)
  if (ruled) return ruled
  const example = context.exampleKinds.get(descriptionShape(movement.description))
  return (example && fitKind(example, movement.direction, product)) ?? fallbackKind(product, movement.direction)
}

const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)

/**
 * One statement per calendar month the list covers (contract decision 5):
 * from the first of the month to its last day, or to the last movement's date
 * in the last month. Movements are in date order, a list printed newest first
 * turned around so a day keeps its printed order. Controls (decision 8): each
 * month's `balance` when the list has a balance column and one currency; on the
 * last month, `rows` (expected 0, actual the rows that did not read), the
 * footer's printed debits and credits against the whole list's, and its
 * printed closing balance against the opening one plus the movements. Every
 * month of a signed list whose sign nothing in the file confirms (`signEvidence`
 * `none`) carries a failed `direction` (expected 0, actual 1).
 */
export function toStatements(applied: Applied, context: ListContext): ParsedStatement[] {
  const { structure, fileName } = context
  if (applied.movements.length === 0) return []
  const card = structure.product === 'credit-card'
  const printedName = structure.bank_name?.trim() || context.printedBank?.trim() || ''
  const bank: BankId = bankOf(printedName)
  const slug = bank === 'other' ? `${plainText(printedName).toLowerCase().replace(/ /g, '-') || 'banco'}:` : ''
  const digits = last4(structure.account_last_digits ?? '')
  const accountId = `${card ? 'cc' : 'bank'}:${bank}:${slug}${digits.length === 4 ? digits : `list-${context.layoutKey}`}`
  const currencies = [...new Set(applied.movements.map((movement) => movement.currency))]
  const account: Account = {
    id: accountId,
    kind: structure.product,
    label: digits.length === 4 ? `${card ? 'TARJETA' : 'CUENTA'} ···${digits}` : card ? 'TARJETA' : 'CUENTA',
    ...(!card && currencies.length === 1 ? { currency: currencies[0] } : {}),
    ...(digits.length === 4 ? (card ? { principalCard: digits } : { accountNumber: digits }) : {}),
  }

  const chronological = chronologicalOrder(applied.movements)
  const months = new Map<string, Movement[]>()
  for (const movement of chronological) {
    const month = movement.date.slice(0, 7)
    const list = months.get(month)
    if (list) list.push(movement)
    else months.set(month, [movement])
  }
  const balanceControls = balanceByMonth(chronological, applied, card)

  const entries = [...months]
  return entries.map(([month, movements], index) => {
    const isLast = index === entries.length - 1
    const transactions = movements.map((movement, row): Transaction => {
      const kind = movementKind(movement, context)
      return {
        id: `t${row + 1}`,
        accountId,
        date: movement.date,
        description: movement.description,
        ...rowParts(movement.description, kind, structure.product),
        currency: movement.currency,
        amount: movement.cents / 100,
        direction: movement.direction,
        kind,
        ...(movement.reference ? { reference: movement.reference } : {}),
        ...((movement.card ?? (card && digits.length === 4 ? digits : undefined)) && (card || kind === 'purchase' || kind === 'refund')
          ? { card: movement.card ?? digits }
          : {}),
      }
    })
    const controls: ControlTotal[] = []
    const balance = balanceControls.get(month)
    if (balance) controls.push({ accountId, label: 'balance', currency: balance.currency, expected: balance.expected / 100, actual: balance.actual / 100 })
    if (isLast) controls.push(...fileControls(applied, accountId, card, currencies[0]))
    // Nothing in the file confirms the AI's sign convention: the page's caution must show.
    if (applied.signEvidence === 'none') controls.push({ accountId, label: 'direction', currency: currencies[0], expected: 0, actual: 1 })
    return {
      fileName,
      bank,
      ...(printedName ? { bankName: printedName } : {}),
      readWithAi: true,
      source: 'table',
      kind: structure.product,
      statementDate: isLast ? movements[movements.length - 1].date : lastDay(month),
      periodStart: `${month}-01`,
      accounts: [account],
      transactions,
      controls,
    }
  })
}

/** Movements by date; a list printed newest first is turned around first, so a day keeps its printed order. */
function chronologicalOrder(movements: readonly Movement[]): Movement[] {
  const first = movements[0].date
  const last = movements[movements.length - 1].date
  const ordered = last < first ? [...movements].reverse() : [...movements]
  return ordered.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

/**
 * Each month's closing balance as printed (the balance of its last movement
 * that prints one) against the opening balance plus the month's movements. The
 * opening is the previous month's computed closing, the `Saldo anterior` line
 * for the first month, or else the first printed balance less its own movement.
 * Whether a credit raises the balance (an account) or lowers it (a card's debt)
 * is taken from the rows: the way more consecutive balances agree with.
 */
function balanceByMonth(movements: readonly Movement[], applied: Applied, card: boolean): Map<string, { currency: Currency; expected: number; actual: number }> {
  const result = new Map<string, { currency: Currency; expected: number; actual: number }>()
  const currencies = new Set(movements.map((movement) => movement.currency))
  if (currencies.size !== 1 || !movements.some((movement) => movement.balance !== undefined)) return result
  const currency = movements[0].currency

  const agreeing = (sign: 1 | -1) => {
    let count = 0
    for (let index = 1; index < movements.length; index++) {
      const [before, after] = [movements[index - 1].balance, movements[index].balance]
      if (before !== undefined && after !== undefined && after - before === sign * effect(movements[index])) count++
    }
    return count
  }
  const plus = agreeing(1)
  const minus = agreeing(-1)
  const sign: 1 | -1 = plus === minus ? (card ? -1 : 1) : plus > minus ? 1 : -1

  const firstPrinted = movements.findIndex((movement) => movement.balance !== undefined)
  const openingLine = applied.printed.find((figure) => figure.label === 'opening' && figure.currency === currency)
  let running =
    openingLine?.cents ?? (movements[firstPrinted].balance ?? 0) - sign * movements.slice(0, firstPrinted + 1).reduce((sum, movement) => sum + effect(movement), 0)
  let month = movements[0].date.slice(0, 7)
  let printed: number | undefined
  let atPrinted = running
  const close = () => {
    if (printed !== undefined) result.set(month, { currency, expected: printed, actual: atPrinted })
  }
  for (const movement of movements) {
    const current = movement.date.slice(0, 7)
    if (current !== month) {
      close()
      month = current
      printed = undefined
    }
    running += sign * effect(movement)
    if (movement.balance !== undefined) {
      printed = movement.balance
      atPrinted = running
    }
  }
  close()
  return result
}

/** A movement's change to an account's balance, in cents: credits add. */
function effect(movement: Movement): number {
  return movement.direction === 'in' ? movement.cents : -movement.cents
}

/** The controls of the whole list, on its last statement. */
function fileControls(applied: Applied, accountId: string, card: boolean, mainCurrency: Currency): ControlTotal[] {
  const controls: ControlTotal[] = [{ accountId, label: 'rows', currency: mainCurrency, expected: 0, actual: applied.unparsed.length }]
  const sums = (currency: Currency, direction: 'out' | 'in') =>
    applied.movements.filter((movement) => movement.currency === currency && movement.direction === direction).reduce((sum, movement) => sum + movement.cents, 0)
  for (const figure of applied.printed) {
    if (figure.label === 'debits' || figure.label === 'credits') {
      const actual = sums(figure.currency, figure.label === 'debits' ? 'out' : 'in')
      controls.push({ accountId, label: figure.label, currency: figure.currency, expected: figure.cents / 100, actual: actual / 100 })
    }
  }
  const closing = applied.printed.filter((figure) => figure.label === 'closing')
  for (const figure of closing) {
    const opening = applied.printed.find((candidate) => candidate.label === 'opening' && candidate.currency === figure.currency)
    if (!opening) continue
    const net = sums(figure.currency, 'in') - sums(figure.currency, 'out')
    const actual = opening.cents + (card ? -net : net)
    controls.push({ accountId, label: 'balance', currency: figure.currency, expected: figure.cents / 100, actual: actual / 100 })
  }
  return controls
}
