import { describe, expect, test } from 'vitest'
import type { Account, Currency, ParsedStatement, Transaction } from '../domain/types'
import { failedControls, mergeStatements } from './index'

type Row = [date: string, amount: number, currency?: Currency, card?: string]

let counter = 0
function row(accountId: string, [date, amount, currency = 'CRC', card]: Row, description = `COMERCIO ${amount}`): Transaction {
  return { id: `t${++counter}`, accountId, date, description, currency, amount, direction: 'out', kind: 'purchase', ...(card ? { card } : {}) }
}

function statement(fields: Pick<ParsedStatement, 'fileName' | 'statementDate'> & Partial<ParsedStatement>, account: Account, rows: Row[]): ParsedStatement {
  return { bank: 'bac', kind: account.kind, accounts: [account], transactions: rows.map((fieldsOfRow) => row(account.id, fieldsOfRow)), controls: [], ...fields }
}

/** One month of a list, as the list reader returns it. */
const month = (fileName: string, account: Account, start: string, end: string, rows: Row[]) =>
  statement({ fileName, source: 'table', readWithAi: true, periodStart: start, statementDate: end }, account, rows)

const listCard: Account = { id: 'cc:bac:5678', kind: 'credit-card', label: 'Tarjeta ···5678', principalCard: '5678' }
const otherCard: Account = { id: 'cc:bac:2222', kind: 'credit-card', label: 'Tarjeta ···2222', principalCard: '2222' }
/** A list that prints no digits: the reader names its account by the file's layout. */
const layoutCard: Account = { id: 'cc:bac:list-1a2b3c4d', kind: 'credit-card', label: 'TARJETA' }
/** The same card as a BAC parser names it: by the account's digits, with the card's in `principalCard`. */
const pdfCard: Account = { id: 'cc:9012', kind: 'credit-card', label: 'VISA ···5678', brand: 'VISA', principalCard: '5678' }
const pdfAccount: Account = { id: 'bank:CR05010200009999991234', kind: 'bank-account', label: 'CR05 ···1234', accountNumber: '999991234', currency: 'CRC' }
const listAccount: Account = { id: 'bank:bac:1234', kind: 'bank-account', label: 'Cuenta ···1234', accountNumber: '1234' }

const movements = (set: { transactions: Transaction[] }) => set.transactions.map((transaction) => `${transaction.accountId} ${transaction.date} ${transaction.amount} ${transaction.currency}`)

describe('lists of transactions in the merge', () => {
  test('one card exported as a colones file and a dollars file loses nothing', () => {
    const colones = month('colones.csv', listCard, '2027-01-01', '2027-01-31', [['2027-01-10', 5000], ['2027-01-12', 1200]])
    const dollars = month('dolares.csv', listCard, '2027-01-01', '2027-01-31', [['2027-01-10', 20, 'USD'], ['2027-01-12', 8, 'USD']])
    expect(movements(mergeStatements([colones, dollars]))).toEqual([
      'cc:bac:5678 2027-01-10 5000 CRC',
      'cc:bac:5678 2027-01-10 20 USD',
      'cc:bac:5678 2027-01-12 1200 CRC',
      'cc:bac:5678 2027-01-12 8 USD',
    ])
  })

  test('two different cards that print no digits, in the same layout on the same days, are two accounts and lose nothing', () => {
    const first = month('tarjeta-a.csv', layoutCard, '2027-01-01', '2027-01-31', [['2027-01-10', 100], ['2027-01-11', 300]])
    const second = month('tarjeta-b.csv', layoutCard, '2027-01-01', '2027-01-31', [['2027-01-10', 200], ['2027-01-11', 300], ['2027-01-11', 400]])
    expect(movements(mergeStatements([first, second])).sort()).toEqual([
      'cc:bac:list-1a2b3c4d 2027-01-10 100 CRC',
      'cc:bac:list-1a2b3c4d 2027-01-11 300 CRC',
      'cc:bac:list-1a2b3c4d-2 2027-01-10 200 CRC',
      'cc:bac:list-1a2b3c4d-2 2027-01-11 300 CRC',
      'cc:bac:list-1a2b3c4d-2 2027-01-11 400 CRC',
    ])
  })

  test('the same list loaded twice counts every movement once', () => {
    const list = () => [
      month('movimientos.csv', listCard, '2027-01-01', '2027-01-31', [['2027-01-05', 100], ['2027-01-05', 100], ['2027-01-20', 200]]),
      month('movimientos.csv', listCard, '2027-02-01', '2027-02-10', [['2027-02-03', 300]]),
    ]
    const set = mergeStatements([...list(), ...list()])
    expect(movements(set)).toEqual(['cc:bac:5678 2027-01-05 100 CRC', 'cc:bac:5678 2027-01-05 100 CRC', 'cc:bac:5678 2027-01-20 200 CRC', 'cc:bac:5678 2027-02-03 300 CRC'])
    expect(set.statements).toHaveLength(2)
  })

  test('two exports that overlap by a week count each movement once, and a day exported halfway counts in full', () => {
    const older = month('enero.csv', listCard, '2027-01-01', '2027-01-15', [['2027-01-02', 10], ['2027-01-09', 15], ['2027-01-15', 20]])
    const newer = month('enero-febrero.csv', listCard, '2027-01-09', '2027-01-31', [['2027-01-09', 15], ['2027-01-15', 20], ['2027-01-15', 25], ['2027-01-28', 30]])
    expect(movements(mergeStatements([older, newer]))).toEqual([
      'cc:bac:5678 2027-01-02 10 CRC',
      'cc:bac:5678 2027-01-09 15 CRC',
      'cc:bac:5678 2027-01-15 20 CRC',
      'cc:bac:5678 2027-01-15 25 CRC',
      'cc:bac:5678 2027-01-28 30 CRC',
    ])
  })

  test('a PDF statement owns every day of its period, across two months of a list', () => {
    const january = month('movimientos.csv', listCard, '2027-01-01', '2027-01-31', [['2027-01-03', 1], ['2027-01-10', 2], ['2027-01-25', 3]])
    const february = month('movimientos.csv', listCard, '2027-02-01', '2027-02-28', [['2027-02-05', 4], ['2027-02-15', 5]])
    const pdf = statement({ fileName: 'tarjeta.pdf', periodStart: '2027-01-08', statementDate: '2027-02-07' }, pdfCard, [['2027-01-10', 2], ['2027-02-01', 6]])
    const set = mergeStatements([january, february, pdf])
    expect(movements(set)).toEqual(['cc:9012 2027-01-03 1 CRC', 'cc:9012 2027-01-10 2 CRC', 'cc:9012 2027-02-01 6 CRC', 'cc:9012 2027-02-15 5 CRC'])
    expect(set.accounts).toEqual([pdfCard])
  })

  test('a statement that prints no start covers from the day after the previous one, or a month back', () => {
    const pdfs = [
      statement({ fileName: 'enero.pdf', statementDate: '2027-01-31' }, pdfAccount, [['2027-01-15', 50]]),
      statement({ fileName: 'febrero.pdf', statementDate: '2027-02-28' }, pdfAccount, [['2027-02-10', 70]]),
    ]
    // The export dates the February movement a day later than the statement, and has one more on a day the statement has no rows.
    const list = month('cuenta.csv', listAccount, '2027-02-01', '2027-02-28', [['2027-02-11', 70], ['2027-02-20', 90]])
    const older = month('cuenta.csv', listAccount, '2026-12-01', '2026-12-31', [['2026-12-31', 30]])
    expect(movements(mergeStatements([...pdfs, list, older]))).toEqual([
      `bank:CR05010200009999991234 2026-12-31 30 CRC`,
      `bank:CR05010200009999991234 2027-01-15 50 CRC`,
      `bank:CR05010200009999991234 2027-02-10 70 CRC`,
    ])
  })

  test('a list of one additional card in dollars joins the card statement that holds that card', () => {
    const pdf = statement({ fileName: 'tarjeta.pdf', periodStart: '2027-01-08', statementDate: '2027-02-07' }, pdfCard, [['2027-01-10', 2, 'CRC', '5678'], ['2027-01-12', 9, 'USD', '4444']])
    const additional = month('adicional.csv', { ...listCard, id: 'cc:bac:4444', principalCard: '4444' }, '2027-01-01', '2027-01-31', [['2027-01-12', 9, 'USD'], ['2027-01-05', 3, 'USD']])
    const stranger = month('otra.csv', { ...listCard, id: 'cc:bac:7777', principalCard: '7777' }, '2027-01-01', '2027-01-31', [['2027-01-12', 9, 'USD']])
    expect(movements(mergeStatements([pdf, additional, stranger]))).toEqual([
      'cc:9012 2027-01-05 3 USD',
      'cc:9012 2027-01-10 2 CRC',
      'cc:9012 2027-01-12 9 USD',
      'cc:bac:7777 2027-01-12 9 USD',
    ])
  })

  test('a list that prints no digits beside PDFs: each row a PDF holds goes once, one to one', () => {
    const pdf = statement({ fileName: 'tarjeta.pdf', periodStart: '2027-01-08', statementDate: '2027-02-07' }, pdfCard, [['2027-01-10', 2], ['2027-01-20', 4]])
    const list = month('movimientos.csv', layoutCard, '2027-01-01', '2027-01-31', [['2027-01-10', 2], ['2027-01-10', 2], ['2027-01-21', 4], ['2027-01-25', 6]])
    expect(movements(mergeStatements([pdf, list]))).toEqual([
      'cc:9012 2027-01-10 2 CRC',
      'cc:bac:list-1a2b3c4d 2027-01-10 2 CRC',
      'cc:9012 2027-01-20 4 CRC',
      'cc:bac:list-1a2b3c4d 2027-01-21 4 CRC',
      'cc:bac:list-1a2b3c4d 2027-01-25 6 CRC',
    ])
  })

  test('two cards of one bank stay two accounts, and another bank with the same digits is not the PDF account', () => {
    const mine = month('tarjeta-5678.csv', listCard, '2027-01-01', '2027-01-31', [['2027-01-10', 1]])
    const other = month('tarjeta-2222.csv', otherCard, '2027-01-01', '2027-01-31', [['2027-01-10', 1]])
    const elsewhere = { ...month('otro.csv', { ...listCard, id: 'cc:promerica:5678' }, '2027-01-01', '2027-01-31', [['2027-01-10', 7]]), bank: 'promerica' as const }
    const pdf = statement({ fileName: 'tarjeta.pdf', periodStart: '2027-01-01', statementDate: '2027-01-31' }, pdfCard, [['2027-01-10', 1]])
    expect(movements(mergeStatements([mine, other, elsewhere, pdf])).sort()).toEqual([
      'cc:9012 2027-01-10 1 CRC',
      'cc:bac:2222 2027-01-10 1 CRC',
      'cc:promerica:5678 2027-01-10 7 CRC',
    ])
  })

  test('the order the files are loaded in does not change the result', () => {
    const files = [
      month('enero.csv', listCard, '2027-01-01', '2027-01-15', [['2027-01-02', 10], ['2027-01-15', 20]]),
      month('enero-b.csv', listCard, '2027-01-01', '2027-01-31', [['2027-01-15', 20], ['2027-01-15', 25], ['2027-01-28', 30]]),
      month('sin-digitos.csv', layoutCard, '2027-01-01', '2027-01-31', [['2027-01-20', 4], ['2027-01-21', 5]]),
      statement({ fileName: 'tarjeta.pdf', periodStart: '2027-01-16', statementDate: '2027-02-15' }, pdfCard, [['2027-01-20', 4], ['2027-01-28', 30]]),
    ]
    const result = (set: ParsedStatement[]) => movements(mergeStatements(set)).sort()
    const expected = result(files)
    for (const order of [[3, 2, 1, 0], [1, 3, 0, 2], [2, 0, 3, 1]]) expect(result(order.map((index) => files[index]))).toEqual(expected)
  })
})

describe('lists that print no digits, told apart by account', () => {
  const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']
  const last = (mm: string) => new Date(Date.UTC(2027, Number(mm), 0)).toISOString().slice(0, 10)
  /** One file of months: a run of statements as the list reader returns them, a few rows each. */
  const file = (fileName: string, account: Account, months: string[], amount: (mm: string, day: number) => number) =>
    months.map((mm) => month(fileName, account, `2027-${mm}-01`, last(mm), [3, 14, 25].map((day): Row => [`2027-${mm}-${day}`, amount(mm, day)])))
  const accountsOf = (set: { accounts: Account[] }) => set.accounts.map((account) => account.id).sort()

  test('a year of one account in twelve monthly files stays one account', () => {
    const files = MONTHS.flatMap((mm) => file(`cuenta-${mm}.csv`, layoutCard, [mm], (_, day) => day * 100))
    const set = mergeStatements(files)
    expect(accountsOf(set)).toEqual(['cc:bac:list-1a2b3c4d'])
    expect(set.transactions).toHaveLength(36)
  })

  test('seven files of seven accounts over the same year become seven accounts and keep every row', () => {
    const files = [1, 2, 3, 4, 5, 6, 7].flatMap((n) => file(`movimientos-${n}.csv`, layoutCard, MONTHS, (mm, day) => n * 1000 + Number(mm) * 10 + day))
    const set = mergeStatements(files)
    expect(accountsOf(set)).toEqual(['cc:bac:list-1a2b3c4d', ...[2, 3, 4, 5, 6, 7].map((n) => `cc:bac:list-1a2b3c4d-${n}`)].sort())
    expect(set.transactions).toHaveLength(7 * 36)
    expect(set.accounts.map((account) => account.label).sort()).toEqual(['TARJETA', 'TARJETA 2', 'TARJETA 3', 'TARJETA 4', 'TARJETA 5', 'TARJETA 6', 'TARJETA 7'])
  })

  test('an account exported twice with different ranges stays one account and counts once', () => {
    const amount = (mm: string, day: number) => Number(mm) * 100 + day
    const set = mergeStatements([...file('enero-junio.csv', layoutCard, MONTHS.slice(0, 6), amount), ...file('abril-diciembre.csv', layoutCard, MONTHS.slice(3), amount)])
    expect(accountsOf(set)).toEqual(['cc:bac:list-1a2b3c4d'])
    expect(set.transactions).toHaveLength(36)
  })

  test('two accounts whose files never share a day cannot be told apart: one account, no movement lost', () => {
    const set = mergeStatements([...file('enero.csv', layoutCard, ['01'], () => 10), ...file('marzo.csv', layoutCard, ['03'], () => 20)])
    expect(accountsOf(set)).toEqual(['cc:bac:list-1a2b3c4d'])
    expect(set.transactions).toHaveLength(6)
  })

  test('the order the files are loaded in does not change the accounts', () => {
    const files = [
      file('a.csv', layoutCard, MONTHS.slice(0, 6), (mm, day) => 1000 + Number(mm) * 10 + day),
      file('b.csv', layoutCard, MONTHS.slice(0, 6), (mm, day) => 2000 + Number(mm) * 10 + day),
      file('a-otra-vez.csv', layoutCard, MONTHS.slice(3, 9), (mm, day) => 1000 + Number(mm) * 10 + day),
      file('c.csv', layoutCard, MONTHS.slice(2, 4), (mm, day) => 3000 + Number(mm) * 10 + day),
    ]
    const result = (order: number[]) =>
      movements(mergeStatements(order.flatMap((index) => files[index]))).sort()
    const expected = result([0, 1, 2, 3])
    expect(new Set(expected.map((line) => line.split(' ')[0])).size).toBe(3)
    for (const order of [[3, 2, 1, 0], [2, 0, 3, 1], [1, 3, 0, 2]]) expect(result(order)).toEqual(expected)
  })
})

describe('copies of one statement', () => {
  test('the copy that reconciles stays, whichever was loaded first', () => {
    const clean = statement({ fileName: 'tarjeta.pdf', periodStart: '2027-01-08', statementDate: '2027-02-07' }, pdfCard, [['2027-01-10', 2]])
    const beside = {
      ...clean,
      fileName: 'unidos.pdf',
      mergedFile: { parts: 2, unread: 1 },
      controls: [{ accountId: pdfCard.id, label: 'pages' as const, currency: 'CRC' as const, expected: 0, actual: 1 }],
    }
    for (const order of [[clean, beside], [beside, clean]]) {
      const [kept] = mergeStatements(order).statements
      expect(kept.fileName).toBe('tarjeta.pdf')
      expect(failedControls(kept)).toEqual([])
    }
  })
})
