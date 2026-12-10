import type { Account, ParsedStatement, Transaction } from '../domain/types'

/** The last four digits an account goes by: of its id, its principal card and its own number. */
function digitsOf(account: Account): string[] {
  const digits = [account.id.replace(/\D/g, '').slice(-4), account.principalCard, account.accountNumber?.slice(-4)]
  return [...new Set(digits.filter((value): value is string => value !== undefined && value.length === 4))]
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10)

/** Every ISO day from `from` to `to`, both included. */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = []
  for (let day = new Date(`${from}T00:00:00Z`); isoDay(day) <= to; day.setUTCDate(day.getUTCDate() + 1)) days.push(isoDay(day))
  return days
}

function shiftDays(day: string, by: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + by)
  return isoDay(date)
}

/** A month before the cut, plus one day: the period of a statement that prints no start and has no earlier statement loaded. */
function monthBefore(cut: string): string {
  const date = new Date(`${cut}T00:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() - 1)
  return shiftDays(isoDay(date), 1)
}

/** A list printed no account digits: the list reader named the account by its layout. */
const byLayout = (accountId: string) => /:list-[^:]*$/.test(accountId)

/** What makes two rows the same movement in another source's copy: day, currency, direction and amount. */
const movement = (row: Transaction) => `${row.date}|${row.currency}|${row.direction}|${Math.round(row.amount * 100)}`

/** `part` holds every movement of `whole`, counted (two equal purchases are two). */
function contains(whole: readonly string[], part: readonly string[]): boolean {
  const left = new Map<string, number>()
  for (const key of whole) left.set(key, (left.get(key) ?? 0) + 1)
  for (const key of part) {
    const count = left.get(key) ?? 0
    if (count === 0) return false
    left.set(key, count - 1)
  }
  return true
}

/**
 * Lists that print no digits share one account id per bank, product and
 * layout (`…:list-<layout>`). Here they get one account per real account,
 * inferred from the files: a file is one list's run of months as loaded
 * (same name and id, cut dates rising). Files, taken by first date, then name,
 * then content, join the first account all of whose files agree with them: on
 * every day and currency both print, the same movements or one holding the
 * other's (the same account exported twice); files that share no day agree.
 * A file that agrees with no account opens a new one, `<id>-2`, `<id>-3`…
 * Two accounts whose files never share a day cannot be told apart and stay
 * one account; no movement is lost.
 */
function separateLayoutAccounts(statements: readonly ParsedStatement[]): ParsedStatement[] {
  interface Unit {
    id: string
    members: number[]
    days: Map<string, string[]>
    first: string
    key: string
  }
  const units: Unit[] = []
  let current: (Unit & { fileName: string; last: string }) | undefined
  statements.forEach((statement, index) => {
    const id = statement.source === 'table' ? statement.accounts.find((account) => byLayout(account.id))?.id : undefined
    if (!id) return
    if (!current || current.id !== id || current.fileName !== statement.fileName || statement.statementDate <= current.last) {
      current = { id, fileName: statement.fileName, last: statement.statementDate, members: [], days: new Map(), first: '9999-99-99', key: '' }
      units.push(current)
    }
    current.last = statement.statementDate
    current.members.push(index)
    for (const row of statement.transactions) {
      const day = `${row.date}|${row.currency}`
      current.days.set(day, [...(current.days.get(day) ?? []), `${row.direction}|${Math.round(row.amount * 100)}`])
      if (row.date < current.first) current.first = row.date
    }
  })
  if (units.length < 2) return [...statements]
  for (const unit of units) {
    unit.key = [...unit.days].map(([day, movements]) => `${day}:${[...movements].sort().join(',')}`).sort().join(';')
  }
  const fileName = (unit: Unit) => statements[unit.members[0]].fileName
  const ordered = [...units].sort((a, b) => a.first.localeCompare(b.first) || fileName(a).localeCompare(fileName(b)) || a.key.localeCompare(b.key))

  const agree = (a: Unit, b: Unit) =>
    [...a.days].every(([day, movements]) => {
      const other = b.days.get(day)
      return !other || contains(other, movements) || contains(movements, other)
    })
  const accounts = new Map<string, Unit[][]>()
  const groupOf = new Map<Unit, number>()
  for (const unit of ordered) {
    const groups = accounts.get(unit.id) ?? []
    let group = groups.findIndex((members) => members.every((member) => agree(unit, member)))
    if (group < 0) group = groups.push([]) - 1
    groups[group].push(unit)
    accounts.set(unit.id, groups)
    groupOf.set(unit, group)
  }

  const separated = [...statements]
  for (const unit of units) {
    const group = groupOf.get(unit) ?? 0
    if (group === 0) continue
    const id = `${unit.id}-${group + 1}`
    for (const index of unit.members) {
      const statement = statements[index]
      separated[index] = {
        ...statement,
        accounts: statement.accounts.map((account) => (account.id === unit.id ? { ...account, id, label: `${account.label} ${group + 1}` } : account)),
        transactions: statement.transactions.map((row) => (row.accountId === unit.id ? { ...row, accountId: id } : row)),
        controls: statement.controls.map((control) => (control.accountId === unit.id ? { ...control, accountId: id } : control)),
      }
    }
  }
  return separated
}

/**
 * Settles what lists of transactions (`source: 'table'`) add when other lists
 * or statement documents (PDF or image) hold the same movements. The result
 * does not depend on the order the files were loaded in.
 *
 * 1. A list's account that a document also holds, by bank, product and last
 *    four digits (of the account, its principal card, or any card on its rows),
 *    becomes the document's account, and every day the document covers is the
 *    document's: its period and every day it has rows on. A document without a
 *    printed start covers from the day after the same account's previous
 *    statement, when one is loaded, else from a month before its cut.
 * 2. Lists with the same account id are compared per currency and day: when
 *    one list's rows that day are all in another's (amount and direction,
 *    counted), only the larger counts; equal days count once; otherwise both
 *    are kept, since they are different movements.
 * 3. A list that prints no digits cannot join an account: each of its rows
 *    equal to a row of a document of the same bank and product (day, currency,
 *    direction and amount, one to one) is that movement and is dropped.
 *
 * A list month left with no rows is dropped. Lists without digits are first
 * told apart by account (`separateLayoutAccounts`).
 */
export function oneSourcePerDay(loaded: readonly ParsedStatement[]): ParsedStatement[] {
  const statements = separateLayoutAccounts(loaded)
  const documents = statements.filter((statement) => statement.source !== 'table')

  // 1. Accounts the documents hold, and the days they cover.
  const owners = new Map<string, Account>()
  for (const statement of documents) {
    for (const account of statement.accounts) {
      const cards = statement.transactions.filter((row) => row.accountId === account.id && row.card).map((row) => row.card!)
      for (const digits of new Set([...digitsOf(account), ...cards])) owners.set(`${statement.bank}|${account.kind}|${digits}`, account)
    }
  }
  const cuts = new Map<string, string[]>()
  for (const statement of documents) {
    for (const account of statement.accounts) cuts.set(account.id, [...(cuts.get(account.id) ?? []), statement.statementDate])
  }
  const covered = new Map<string, Set<string>>()
  const cover = (accountId: string, days: string[]) => {
    const set = covered.get(accountId) ?? new Set<string>()
    for (const day of days) set.add(day)
    covered.set(accountId, set)
  }
  for (const statement of documents) {
    for (const account of statement.accounts) {
      const previous = (cuts.get(account.id) ?? []).filter((cut) => cut < statement.statementDate).sort().at(-1)
      const start = statement.periodStart ?? (previous ? shiftDays(previous, 1) : monthBefore(statement.statementDate))
      cover(account.id, daysBetween(start, statement.statementDate))
    }
    for (const row of statement.transactions) cover(row.accountId, [row.date])
  }

  // Each list's accounts as the documents name them, and its rows still unsettled.
  const kept = new Map<number, Transaction[]>()
  const aliases = new Map<number, Map<string, Account>>()
  statements.forEach((statement, index) => {
    if (statement.source !== 'table') return
    const alias = new Map<string, Account>()
    for (const account of statement.accounts) {
      const owner = digitsOf(account)
        .map((digits) => owners.get(`${statement.bank}|${account.kind}|${digits}`))
        .find(Boolean)
      alias.set(account.id, owner ?? account)
    }
    aliases.set(index, alias)
    const rows: Transaction[] = []
    for (const row of statement.transactions) {
      const accountId = alias.get(row.accountId)?.id ?? row.accountId
      if (!covered.get(accountId)?.has(row.date)) rows.push(accountId === row.accountId ? row : { ...row, accountId })
    }
    kept.set(index, rows)
  })

  // 2. Lists against lists: per account, currency and day, a group of rows another list's group holds goes.
  const groups = new Map<string, { index: number; rows: Transaction[]; movements: string[]; content: string }[]>()
  for (const [index, rows] of kept) {
    const byDay = new Map<string, Transaction[]>()
    for (const row of rows) {
      const key = `${row.accountId}|${row.currency}|${row.date}`
      byDay.set(key, [...(byDay.get(key) ?? []), row])
    }
    for (const [key, dayRows] of byDay) {
      const movements = dayRows.map(movement).sort()
      // Equal groups keep the one whose rows sort first, so the order of loading does not matter.
      const content = dayRows.map((row) => `${movement(row)}|${row.description}`).sort().join('\n')
      groups.set(key, [...(groups.get(key) ?? []), { index, rows: dayRows, movements, content }])
    }
  }
  const dropped = new Set<Transaction>()
  for (const candidates of groups.values()) {
    for (const group of candidates) {
      const covers = candidates.some((other) => {
        if (other === group || !contains(other.movements, group.movements)) return false
        if (other.movements.length > group.movements.length) return true
        return other.content < group.content || (other.content === group.content && other.index < group.index)
      })
      if (covers) for (const row of group.rows) dropped.add(row)
    }
  }

  // 3. Lists without digits against the documents of the same bank and product, movement by movement.
  const pool = new Map<string, number>()
  for (const statement of documents) {
    for (const row of statement.transactions) {
      const key = `${statement.bank}|${statement.kind}|${movement(row)}`
      pool.set(key, (pool.get(key) ?? 0) + 1)
    }
  }
  const unjoined = [...kept.entries()]
    .flatMap(([index, rows]) => rows.filter((row) => byLayout(row.accountId) && !dropped.has(row)).map((row) => ({ index, row })))
    .sort((a, b) => `${movement(a.row)}|${a.row.description}`.localeCompare(`${movement(b.row)}|${b.row.description}`) || a.index - b.index)
  for (const { index, row } of unjoined) {
    const key = `${statements[index].bank}|${statements[index].kind}|${movement(row)}`
    const left = pool.get(key) ?? 0
    if (left === 0) continue
    pool.set(key, left - 1)
    dropped.add(row)
  }

  return statements.flatMap((statement, index) => {
    const alias = aliases.get(index)
    if (!alias) return [statement]
    const transactions = (kept.get(index) ?? []).filter((row) => !dropped.has(row))
    if (statement.transactions.length > 0 && transactions.length === 0) return []
    const accounts = [...new Map(statement.accounts.map((account) => alias.get(account.id) ?? account).map((account) => [account.id, account])).values()]
    const controls = statement.controls.map((control) => ({ ...control, accountId: alias.get(control.accountId)?.id ?? control.accountId }))
    return [{ ...statement, accounts, transactions, controls }]
  })
}
