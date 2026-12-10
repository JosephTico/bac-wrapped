// Measures reading lists of transactions (contract case 3) against ground truth: the PDF parsers read every
// statement in demo-data/ and reconcile it, so their movements are what an export of the same account holds.
// Each account (or card) becomes one export per layout below, written under artifacts/tmp/table-lab/<layout>/,
// read back through `readTable`, and scored. Prints counts and percentages only, never a row.
//
//   pnpm exec vitest run --config scripts/table-lab/vitest.config.ts scripts/table-lab/table.lab.ts
//
// Modes:
// - `rules`: the AI is a stub that answers the true structure with no example kinds: the device's part alone.
// - `oracle`: the stub also answers, for each example, the most common true kind of its description shape: the most
//   the examples can add.
// - `ai` (only with TABLE_LAB_AI=1, paid): the dev Worker on 8787 answers. One call per layout on a reference file,
//   that structure reused (row numbers moved) for every account of the layout; and one call per account on the first
//   layout for its example kinds. Answers are saved under artifacts/tmp/table-lab/answers/ and reused on later runs.
//   Other people's statements leave the device only as the masked sample.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'vitest'
import { utils, write } from 'xlsx'
import { BANK_NAMES, type BankId, type Currency, type ParsedStatement, type StatementSet, type Transaction, type TransactionKind } from '../../src/domain/types.ts'

// The product's modules use extensionless imports, which this folder's Node typecheck does not resolve: like the
// compatibility-mode lab, they are loaded at run time (Vite resolves them) and typed here by hand.
type ExtractedKind = TransactionKind
const EVIDENCE = ['columns', 'balance', 'wording', 'counts', 'none'] as const
type Evidence = (typeof EVIDENCE)[number]
interface TableSample {
  head: string[][]
  tail: string[][]
  rows: number
  examples: string[][]
}
/** `TableStructure` of `src/ai/table-contract.ts`, mirrored. */
interface TableStructure {
  header_rows: number[]
  first_data_row: number
  last_data_row: number
  date_column: number
  date_order: 'dmy' | 'mdy' | 'ymd'
  description_columns: number[]
  amounts: ((
    | { kind: 'signed'; column: number; positive: 'out' | 'in' }
    | { kind: 'split'; out_column: number; in_column: number }
    | { kind: 'unsigned'; column: number; direction_column: number; out_codes: string[]; in_codes: string[] }
  ) & { currency: Currency | null })[]
  decimal_mark: '.' | ','
  thousands_mark: '.' | ',' | ' ' | null
  currency_column: number | null
  currency_codes: { code: string; currency: Currency }[]
  file_currency: Currency | null
  balance_column: number | null
  reference_column: number | null
  kind_column: number | null
  kind_codes: { code: string; kind: ExtractedKind }[]
  card_column: number | null
  product: 'credit-card' | 'bank-account'
  bank_name: string | null
  account_last_digits: string | null
  example_kinds: (ExtractedKind | null)[]
  reading: 'first' | 'second'
}
type Ask = (sample: TableSample) => Promise<TableStructure>
interface Product {
  parseStatementFile(file: File): Promise<ParsedStatement[]>
  mergeStatements(statements: ParsedStatement[]): StatementSet
  readTable(file: File, options: { structure: Ask; seed: number }): Promise<ParsedStatement[]>
  openTable(data: Uint8Array, fileName: string): Promise<(string | number)[][]>
  applyStructure(
    rows: (string | number)[][],
    structure: TableStructure,
  ): { dateOrderSwapped: boolean; directionsTurned: boolean; signEvidence: Evidence; currencyFromAmounts: Currency | undefined }
  descriptionShape(description: string): string
  currencyFromAmounts(cents: readonly number[]): Currency
}

let product: Product

async function loadProduct(): Promise<Product> {
  const specifiers = ['index', 'table/read', 'table/open', 'table/apply', 'table/sample'].map((path) => `../../src/parser/${path}.ts`)
  const modules = (await Promise.all(specifiers.map((specifier) => import(specifier)))) as Partial<Product>[]
  return Object.assign({}, ...modules) as Product
}

const ROOT = join(import.meta.dirname, '../..')
const DEMO = join(ROOT, 'demo-data')
const OUT = join(ROOT, 'artifacts/tmp/table-lab')
const FOLDERS: Record<string, BankId> = { cc: 'bac', bank: 'bac', bcr: 'bcr', promerica: 'promerica', davibank: 'davibank', davivienda: 'davivienda', bn: 'bn', credisiman: 'credisiman' }
const AI = process.env.TABLE_LAB_AI === '1'
const WORKER = 'http://127.0.0.1:8787/api/table'
/** Paid calls this lab may make in all its runs together. */
const CALL_BUDGET = 25

interface Account {
  label: string
  bank: BankId
  product: 'credit-card' | 'bank-account'
  digits: string
  rows: Transaction[]
}

interface Export {
  name: string
  data: Uint8Array<ArrayBuffer>
  structure: TableStructure
  /** The truth rows this file holds, in the file's order. */
  rows: Transaction[]
  /** True when the file prints a balance column or footer totals, so a removed row must fail a control. */
  checked: boolean
}

// ---------------------------------------------------------------------------------------------
// Formats

const pad = (value: number) => String(value).padStart(2, '0')
const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']

function date(iso: string, style: 'dmy' | 'mdy' | 'iso' | 'dmy2' | 'mon'): string {
  const [y, m, d] = iso.split('-')
  if (style === 'dmy') return `${d}/${m}/${y}`
  if (style === 'mdy') return `${m}/${d}/${y}`
  if (style === 'dmy2') return `${d}-${m}-${y.slice(2)}`
  if (style === 'mon') return `${d}-${MONTHS_ES[Number(m) - 1]}-${y}`
  return iso
}

function money(cents: number, style: 'us' | 'eu' | 'plain'): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const whole = String(Math.floor(abs / 100))
  const fraction = pad(abs % 100)
  if (style === 'plain') return `${sign}${whole}.${fraction}`
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, style === 'us' ? ',' : '.')
  return `${sign}${grouped}${style === 'us' ? '.' : ','}${fraction}`
}

const cents = (row: Transaction) => Math.round(row.amount * 100)
const signed = (row: Transaction) => (row.direction === 'out' ? -cents(row) : cents(row))

function csv(rows: string[][], delimiter: string): string {
  const quote = (cell: string) => (cell.includes(delimiter) || /["\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)
  return rows.map((row) => row.map(quote).join(delimiter)).join('\r\n') + '\r\n'
}

const utf8 = (text: string, bom = false) => new Uint8Array([...(bom ? [0xef, 0xbb, 0xbf] : []), ...new TextEncoder().encode(text)])
const latin1 = (text: string) => new Uint8Array([...text].map((char) => (char.charCodeAt(0) < 256 ? char.charCodeAt(0) : 63)))
const utf16le = (text: string) => new Uint8Array([0xff, 0xfe, ...[...text].flatMap((char) => [char.charCodeAt(0) & 0xff, char.charCodeAt(0) >> 8])])

function workbook(rows: unknown[][], bookType: 'xlsx' | 'biff8'): Uint8Array<ArrayBuffer> {
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet(rows, { cellDates: true }), 'Movimientos')
  return new Uint8Array(write(book, { type: 'array', bookType }) as ArrayBuffer)
}

const localDate = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))

function structure(overrides: Partial<TableStructure> & Pick<TableStructure, 'first_data_row' | 'last_data_row' | 'amounts'>, account: Account): TableStructure {
  return {
    header_rows: [],
    date_column: 0,
    date_order: 'dmy',
    description_columns: [1],
    decimal_mark: '.',
    thousands_mark: ',',
    currency_column: null,
    currency_codes: [],
    file_currency: null,
    balance_column: null,
    reference_column: null,
    kind_column: null,
    kind_codes: [],
    card_column: null,
    product: account.product,
    bank_name: null,
    account_last_digits: null,
    example_kinds: [],
    reading: 'first',
    ...overrides,
  }
}

const currenciesOf = (rows: readonly Transaction[]) => [...new Set(rows.map((row) => row.currency))].sort() as Currency[]
const byCurrency = (rows: readonly Transaction[]) => currenciesOf(rows).map((currency) => [currency, rows.filter((row) => row.currency === currency)] as const)
const sum = (rows: readonly Transaction[], direction: 'out' | 'in') => rows.filter((row) => row.direction === direction).reduce((total, row) => total + cents(row), 0)

/** A running balance per row, from an invented opening, in date order. */
function balances(rows: readonly Transaction[], card: boolean): number[] {
  let running = 1_000_000_00
  return rows.map((row) => (running += card ? -signed(row) : signed(row)))
}

const KIND_CODES: Record<TransactionKind, string> = {
  purchase: 'CO', refund: 'DV', 'card-payment': 'PG', 'points-redemption': 'PT', interest: 'IN', fee: 'CM', tax: 'IM',
  'sinpe-movil': 'SM', transfer: 'TR', payroll: 'PL', 'cash-withdrawal': 'RT', other: 'OT',
}

// ---------------------------------------------------------------------------------------------
// Layouts: each turns an account's movements into the files a bank's site would export.

interface Layout {
  id: string
  what: string
  make(account: Account): Export[]
}

const LAYOUTS: Layout[] = [
  {
    id: 'L1-es-split-dmy-csv',
    what: 'CSV, commas, UTF-8 with mark; title block; Spanish header; dd/mm/yyyy; debit and credit; 1,234.56; one file per currency; balance; footer totals',
    make: (account) =>
      byCurrency(account.rows).map(([currency, rows]) => {
        const card = account.product === 'credit-card'
        const run = balances(rows, card)
        const title = [[BANK_NAMES[account.bank]], [`${card ? 'Tarjeta' : 'Cuenta'} ****${account.digits}`], [`Moneda: ${currency === 'CRC' ? 'Colones' : 'Dólares'}`], []]
        const header = ['Fecha', 'Descripción', 'Referencia', 'Débito', 'Crédito', 'Saldo']
        const body = rows.map((row, index) => [date(row.date, 'dmy'), row.description, row.reference ?? '', row.direction === 'out' ? money(cents(row), 'us') : '', row.direction === 'in' ? money(cents(row), 'us') : '', money(run[index], 'us')])
        const footer = [['', 'Totales', '', money(sum(rows, 'out'), 'us'), money(sum(rows, 'in'), 'us'), '']]
        const all = [...title, header, ...body, ...footer]
        return {
          name: `${account.label}-${currency}.csv`,
          data: utf8(csv(all, ','), true),
          rows,
          checked: true,
          structure: structure(
            {
              header_rows: [4],
              first_data_row: 5,
              last_data_row: 4 + body.length,
              amounts: [{ kind: 'split', out_column: 3, in_column: 4, currency: null }],
              file_currency: currency,
              balance_column: 5,
              reference_column: 2,
              bank_name: BANK_NAMES[account.bank],
              account_last_digits: account.digits,
            },
            account,
          ),
        }
      }),
  },
  {
    id: 'L2-en-signed-mdy-semicolon',
    what: 'CSV, semicolons, Latin-1; English header, no title; MM/DD/YYYY; one signed column, negative is out; 1.234,56; currency column',
    make: (account) => {
      const rows = account.rows
      const body = rows.map((row) => [date(row.date, 'mdy'), row.description, money(signed(row), 'eu'), row.currency])
      return [
        {
          name: `${account.label}.csv`,
          data: latin1(csv([['Date', 'Description', 'Amount', 'Currency'], ...body], ';')),
          rows,
          checked: false,
          structure: structure(
            {
              header_rows: [0],
              first_data_row: 1,
              last_data_row: body.length,
              date_order: 'mdy',
              amounts: [{ kind: 'signed', column: 2, positive: 'in', currency: null }],
              decimal_mark: ',',
              thousands_mark: '.',
              currency_column: 3,
              currency_codes: [
                { code: 'CRC', currency: 'CRC' },
                { code: 'USD', currency: 'USD' },
              ],
            },
            account,
          ),
        },
      ]
    },
  },
  {
    id: 'L3-noheader-iso-tab',
    what: 'TXT, tabs, UTF-16 LE with mark; no header, no title; ISO dates; one signed column, positive is out; 1234.56; one file per currency',
    make: (account) =>
      byCurrency(account.rows).map(([currency, rows]) => {
        const body = rows.map((row) => [date(row.date, 'iso'), row.description, money(-signed(row), 'plain')])
        return {
          name: `${account.label}-${currency}.txt`,
          data: utf16le(csv(body, '\t')),
          rows,
          checked: false,
          structure: structure(
            { first_data_row: 0, last_data_row: body.length - 1, date_order: 'ymd', amounts: [{ kind: 'signed', column: 2, positive: 'out', currency: null }], thousands_mark: null, file_currency: currency },
            account,
          ),
        }
      }),
  },
  {
    id: 'L4-kind-code-csv',
    what: 'CSV, commas, UTF-8; Spanish header; dd-mm-yy; a kind code column; one signed column, negative is out; 1234.56; currency column',
    make: (account) => {
      const rows = account.rows
      const body = rows.map((row) => [date(row.date, 'dmy2'), KIND_CODES[row.kind], row.description, money(signed(row), 'plain'), row.currency === 'CRC' ? 'COL' : 'USD'])
      return [
        {
          name: `${account.label}.csv`,
          data: utf8(csv([['Fecha', 'Tipo', 'Detalle', 'Monto', 'Moneda'], ...body], ',')),
          rows,
          checked: false,
          structure: structure(
            {
              header_rows: [0],
              first_data_row: 1,
              last_data_row: body.length,
              description_columns: [2],
              amounts: [{ kind: 'signed', column: 3, positive: 'in', currency: null }],
              thousands_mark: null,
              currency_column: 4,
              currency_codes: [
                { code: 'COL', currency: 'CRC' },
                { code: 'USD', currency: 'USD' },
              ],
              kind_column: 1,
              kind_codes: Object.entries(KIND_CODES).map(([kind, code]) => ({ code, kind: kind as ExtractedKind })),
            },
            account,
          ),
        },
      ]
    },
  },
  {
    id: 'L5-xlsx-two-currencies',
    what: 'XLSX; title block; Spanish header; date cells; debit and credit per currency (four number columns); footer totals',
    make: (account) => {
      const rows = account.rows
      const amountCell = (row: Transaction, currency: Currency, direction: 'out' | 'in') => (row.currency === currency && row.direction === direction ? cents(row) / 100 : null)
      const body = rows.map((row) => [localDate(row.date), row.description, amountCell(row, 'CRC', 'out'), amountCell(row, 'CRC', 'in'), amountCell(row, 'USD', 'out'), amountCell(row, 'USD', 'in')])
      const total = (currency: Currency, direction: 'out' | 'in') => sum(rows.filter((row) => row.currency === currency), direction) / 100
      const all = [
        [`${BANK_NAMES[account.bank]} - Detalle de movimientos`],
        [],
        ['Fecha', 'Descripción', 'Débitos ₡', 'Créditos ₡', 'Débitos $', 'Créditos $'],
        ...body,
        ['Total', null, total('CRC', 'out'), total('CRC', 'in'), total('USD', 'out'), total('USD', 'in')],
      ]
      return [
        {
          name: `${account.label}.xlsx`,
          data: workbook(all, 'xlsx'),
          rows,
          checked: true,
          structure: structure(
            {
              header_rows: [2],
              first_data_row: 3,
              last_data_row: 2 + body.length,
              date_order: 'ymd',
              amounts: [
                { kind: 'split', out_column: 2, in_column: 3, currency: 'CRC' },
                { kind: 'split', out_column: 4, in_column: 5, currency: 'USD' },
              ],
              thousands_mark: null,
              bank_name: BANK_NAMES[account.bank],
            },
            account,
          ),
        },
      ]
    },
  },
  {
    id: 'L6-xls-html-latin1',
    what: 'XLS that is HTML, Latin-1; title table; Spanish header; dd-mmm-yyyy (ene, feb); debit and credit; 1.234,56; currency column in words; footer totals by label',
    make: (account) => {
      const rows = account.rows
      const cell = (text: string) => `<td>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</td>`
      const tr = (cells: string[]) => `<tr>${cells.map(cell).join('')}</tr>`
      const body = rows.map((row) => tr([date(row.date, 'mon'), row.description, row.currency === 'CRC' ? 'COLONES' : 'DOLARES', row.direction === 'out' ? money(cents(row), 'eu') : '', row.direction === 'in' ? money(cents(row), 'eu') : '']))
      const totals = currenciesOf(rows).map((currency) =>
        tr([`Total débitos ${currency === 'CRC' ? 'colones' : 'dólares'}`, '', currency === 'CRC' ? 'COLONES' : 'DOLARES', money(sum(rows.filter((row) => row.currency === currency), 'out'), 'eu'), money(sum(rows.filter((row) => row.currency === currency), 'in'), 'eu')]),
      )
      const html = `<html><head><meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"></head><body>
<table>${tr([BANK_NAMES[account.bank]])}${tr(['Estado de movimientos'])}</table>
<table>${tr(['Fecha', 'Descripción', 'Moneda', 'Débitos', 'Créditos'])}${body.join('\n')}${totals.join('')}</table></body></html>`
      return [
        {
          name: `${account.label}.xls`,
          data: latin1(html),
          rows,
          checked: true,
          structure: structure(
            {
              header_rows: [0],
              first_data_row: 1,
              last_data_row: body.length,
              amounts: [{ kind: 'split', out_column: 3, in_column: 4, currency: null }],
              decimal_mark: ',',
              thousands_mark: '.',
              currency_column: 2,
              currency_codes: [
                { code: 'COLONES', currency: 'CRC' },
                { code: 'DOLARES', currency: 'USD' },
              ],
              bank_name: BANK_NAMES[account.bank],
            },
            account,
          ),
        },
      ]
    },
  },
  {
    id: 'L7-unsigned-drcr-tab',
    what: 'TSV, tabs, UTF-8; English header; MM/DD/YYYY; unsigned amount with a DR/CR column; 1,234.56; balance; one file per currency; ending balance line',
    make: (account) =>
      byCurrency(account.rows).map(([currency, rows]) => {
        const card = account.product === 'credit-card'
        const run = balances(rows, card)
        const body = rows.map((row, index) => [date(row.date, 'mdy'), row.description, money(cents(row), 'us'), row.direction === 'out' ? 'DR' : 'CR', money(run[index], 'us')])
        const all = [['Posting Date', 'Description', 'Amount', 'Type', 'Balance'], ...body, ['', 'Ending balance', '', '', money(run[run.length - 1], 'us')]]
        return {
          name: `${account.label}-${currency}.tsv`,
          data: utf8(csv(all, '\t')),
          rows,
          checked: true,
          structure: structure(
            {
              header_rows: [0],
              first_data_row: 1,
              last_data_row: body.length,
              date_order: 'mdy',
              amounts: [{ kind: 'unsigned', column: 2, direction_column: 3, out_codes: ['DR'], in_codes: ['CR'], currency: null }],
              file_currency: currency,
              balance_column: 4,
            },
            account,
          ),
        }
      }),
  },
  {
    id: 'L8-xls-biff8-signed',
    what: 'XLS (Excel 97 binary); Spanish header; date cells; one signed number column, negative is out; currency column as ₡ and $',
    make: (account) => {
      const rows = account.rows
      const body = rows.map((row) => [localDate(row.date), row.description, signed(row) / 100, row.currency === 'CRC' ? '₡' : '$'])
      return [
        {
          name: `${account.label}.xls`,
          data: workbook([['Fecha', 'Concepto', 'Monto', 'Moneda'], ...body], 'biff8'),
          rows,
          checked: false,
          structure: structure(
            {
              header_rows: [0],
              first_data_row: 1,
              last_data_row: body.length,
              date_order: 'ymd',
              amounts: [{ kind: 'signed', column: 2, positive: 'in', currency: null }],
              thousands_mark: null,
              currency_column: 3,
              currency_codes: [
                { code: '₡', currency: 'CRC' },
                { code: '$', currency: 'USD' },
              ],
            },
            account,
          ),
        },
      ]
    },
  },
  {
    id: 'L9-newest-first-eu-csv',
    what: 'CSV, commas, UTF-8; title block; Spanish header; newest first; dd/mm/yyyy; debit and credit; 1.234,56 quoted; balance; footer totals; one file per currency',
    make: (account) =>
      byCurrency(account.rows).map(([currency, rows]) => {
        const card = account.product === 'credit-card'
        const run = balances(rows, card)
        const body = rows.map((row, index) => [date(row.date, 'dmy'), row.description, row.direction === 'out' ? money(cents(row), 'eu') : '', row.direction === 'in' ? money(cents(row), 'eu') : '', money(run[index], 'eu')]).reverse()
        const all = [[`${BANK_NAMES[account.bank]} · Movimientos`], ['Fecha', 'Concepto', 'Débito', 'Crédito', 'Saldo'], ...body, ['', 'Total', money(sum(rows, 'out'), 'eu'), money(sum(rows, 'in'), 'eu'), '']]
        return {
          name: `${account.label}-${currency}.csv`,
          data: utf8(csv(all, ',')),
          rows: [...rows].reverse(),
          checked: true,
          structure: structure(
            {
              header_rows: [1],
              first_data_row: 2,
              last_data_row: 1 + body.length,
              amounts: [{ kind: 'split', out_column: 2, in_column: 3, currency: null }],
              decimal_mark: ',',
              thousands_mark: '.',
              file_currency: currency,
              balance_column: 4,
              bank_name: BANK_NAMES[account.bank],
            },
            account,
          ),
        }
      }),
  },
]

// ---------------------------------------------------------------------------------------------
// Ground truth

async function readTruth(): Promise<Account[]> {
  const accounts: Account[] = []
  const counters = new Map<BankId, number>()
  const byBank = new Map<BankId, ParsedStatement[]>()
  for (const [folder, bank] of Object.entries(FOLDERS)) {
    const dir = join(DEMO, folder)
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir).filter((file) => file.toLowerCase().endsWith('.pdf')).sort()) {
      const statements = await product.parseStatementFile(new File([readFileSync(join(dir, name))], name))
      byBank.set(bank, [...(byBank.get(bank) ?? []), ...statements])
    }
  }
  for (const [bank, statements] of byBank) {
    const merged = product.mergeStatements(statements)
    for (const account of merged.accounts) {
      const rows = merged.transactions
        .filter((row: Transaction) => row.accountId === account.id)
        .sort((a: Transaction, b: Transaction) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
        .map((row: Transaction) => ({ ...row, description: printedConcept(row, bank) }))
      if (rows.length === 0) continue
      const index = (counters.get(bank) ?? 0) + 1
      counters.set(bank, index)
      accounts.push({ label: `${bank}-${account.kind === 'credit-card' ? 'card' : 'account'}-${index}`, bank, product: account.kind, digits: account.id.replace(/\D/g, '').slice(-4).padStart(4, '0'), rows })
    }
  }
  return accounts
}

/**
 * The concept as the statement prints it. Two parsers keep only the merchant of a debit-card purchase:
 * BCR prints `COMPRAS EN COMERCIOS - <terminal> +002<merchant>` and BN `<dd-mm-yy> <merchant> <country>`.
 * An export of the same account would print the bank's wording, so it is put back (terminal left out).
 */
function printedConcept(row: Transaction, bank: BankId): string {
  if (row.kind !== 'purchase' && row.kind !== 'refund') return row.description
  if (bank === 'bcr') return `COMPRAS EN COMERCIOS - ${row.description}`
  if (bank === 'bn' && row.place) return `${row.date.slice(8, 10)}-${row.date.slice(5, 7)}-${row.date.slice(2, 4)} ${row.description} ${row.place}`
  return row.description
}

// ---------------------------------------------------------------------------------------------
// Scoring

const COARSE: Record<TransactionKind, string> = {
  purchase: 'spending', refund: 'spending', tax: 'bank-charge', fee: 'bank-charge', interest: 'bank-charge',
  transfer: 'transfer', 'sinpe-movil': 'transfer', payroll: 'transfer', 'card-payment': 'card-payment',
  'cash-withdrawal': 'cash', 'points-redemption': 'rewards', other: 'other',
}

interface Score {
  files: number
  truth: number
  read: number
  matched: number
  kindExact: number
  kindCoarse: number
  months: number
  monthsRight: number
  controls: number
  controlsFailed: number
  unparsed: number
  swapped: number
  turned: number
  /** Files that print no currency, so the device read it from their amounts, and how many of those it read right. */
  fromAmounts: number
  fromAmountsRight: number
  /** Files whose sign each kind of evidence settled, and files left with a failed `direction` control. */
  evidence: Record<Evidence, number>
  directionControl: number
  removedChecked: number
  removedCaught: number
  errors: number
}

const zero = (): Score => ({
  files: 0, truth: 0, read: 0, matched: 0, kindExact: 0, kindCoarse: 0, months: 0, monthsRight: 0, controls: 0, controlsFailed: 0, unparsed: 0, swapped: 0, turned: 0,
  evidence: { columns: 0, balance: 0, wording: 0, counts: 0, none: 0 }, directionControl: 0, fromAmounts: 0, fromAmountsRight: 0, removedChecked: 0, removedCaught: 0, errors: 0,
})
const add = (a: Score, b: Score): Score => ({
  ...(Object.fromEntries(Object.keys(a).filter((key) => key !== 'evidence').map((key) => [key, (a[key as keyof Score] as number) + (b[key as keyof Score] as number)])) as unknown as Score),
  evidence: Object.fromEntries(EVIDENCE.map((key) => [key, a.evidence[key] + b.evidence[key]])) as Record<Evidence, number>,
})

const keyOf = (row: Pick<Transaction, 'date' | 'currency' | 'direction'> & { cents: number }) => `${row.date}|${row.cents}|${row.currency}|${row.direction}`

function score(truth: readonly Transaction[], statements: readonly ParsedStatement[], confusion: Map<string, number>, bank = ''): Score {
  const result = zero()
  result.files = 1
  result.truth = truth.length
  const read = statements.flatMap((statement) => statement.transactions)
  result.read = read.length
  const pool = new Map<string, Transaction[]>()
  for (const row of read) {
    const key = keyOf({ ...row, cents: cents(row) })
    pool.set(key, [...(pool.get(key) ?? []), row])
  }
  for (const row of truth) {
    const candidates = pool.get(keyOf({ ...row, cents: cents(row) }))
    if (!candidates?.length) continue
    const exact = candidates.findIndex((candidate) => candidate.kind === row.kind)
    const [match] = candidates.splice(exact === -1 ? 0 : exact, 1)
    result.matched++
    if (match.kind === row.kind) result.kindExact++
    else {
      const pair = `${bank ? `${bank}: ` : ''}${row.kind} → ${match.kind}`
      confusion.set(pair, (confusion.get(pair) ?? 0) + 1)
    }
    if (COARSE[match.kind] === COARSE[row.kind]) result.kindCoarse++
  }
  const truthMonths = new Map<string, number>()
  for (const row of truth) truthMonths.set(row.date.slice(0, 7), (truthMonths.get(row.date.slice(0, 7)) ?? 0) + 1)
  result.months = truthMonths.size
  for (const statement of statements) {
    const month = statement.periodStart?.slice(0, 7) ?? ''
    if (truthMonths.get(month) === statement.transactions.length && statement.transactions.every((row) => row.date.slice(0, 7) === month)) result.monthsRight++
  }
  const controls = statements.flatMap((statement) => statement.controls)
  result.controls = controls.length
  result.controlsFailed = controls.filter((control) => control.expected !== control.actual).length
  result.unparsed = controls.filter((control) => control.label === 'rows').reduce((total, control) => total + control.actual, 0)
  return result
}

/** The most common true kind of each description shape: what a perfect answer could give the examples. */
function oracleKinds(truth: readonly Transaction[]): Map<string, ExtractedKind> {
  const counts = new Map<string, Map<ExtractedKind, number>>()
  for (const row of truth) {
    const shape = product.descriptionShape(row.description)
    const kinds = counts.get(shape) ?? new Map<ExtractedKind, number>()
    kinds.set(row.kind, (kinds.get(row.kind) ?? 0) + 1)
    counts.set(shape, kinds)
  }
  return new Map([...counts].map(([shape, kinds]) => [shape, [...kinds].sort((a, b) => b[1] - a[1])[0][0]]))
}

function stub(file: Export, examples: 'none' | Map<string, ExtractedKind>) {
  return async (sample: TableSample): Promise<TableStructure> => ({
    ...file.structure,
    example_kinds: sample.examples.map((row: string[]) =>
      examples === 'none' ? null : (examples.get(product.descriptionShape(file.structure.description_columns.map((column: number) => row[column] ?? '').join(' '))) ?? null),
    ),
  })
}

/** The same export with one movement in its middle removed (its row only: footers and balances stay as printed). */
function withoutOneRow(file: Export): Uint8Array<ArrayBuffer> | undefined {
  if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.rows.length < 3) return undefined
  const utf16 = file.data[0] === 0xff && file.data[1] === 0xfe
  const bom = file.data[0] === 0xef
  const text = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(utf16 ? file.data.subarray(2) : bom ? file.data.subarray(3) : file.data)
  const lines = text.split('\r\n')
  const target = file.structure.first_data_row + Math.floor(file.rows.length / 2)
  lines.splice(target, 1)
  const out = lines.join('\r\n')
  return utf16 ? utf16le(out) : utf8(out, bom)
}

const percent = (part: number, whole: number) => (whole === 0 ? '—' : `${((100 * part) / whole).toFixed(1)}%`)

function table(title: string, rows: [string, Score][]): string {
  const lines = [
    `### ${title}`,
    '',
    '| | files | rows | read | right date, amount, currency, direction | kind exact | kind coarse | months right | controls failed | rows not read | date order swapped / sign turned | sign settled by columns / balance / wording / counts / nothing | files with `direction` | currency from amounts (right) | removed row caught |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ]
  for (const [name, s] of rows) {
    lines.push(
      `| ${name} | ${s.files}${s.errors ? ` (${s.errors} errors)` : ''} | ${s.truth} | ${s.read} | ${s.matched} (${percent(s.matched, s.truth)}) | ${s.kindExact} (${percent(s.kindExact, s.matched)}) | ${s.kindCoarse} (${percent(s.kindCoarse, s.matched)}) | ${s.monthsRight}/${s.months} | ${s.controlsFailed}/${s.controls} | ${s.unparsed} | ${s.swapped} / ${s.turned} | ${EVIDENCE.map((key) => s.evidence[key]).join(' / ')} | ${s.directionControl} | ${s.fromAmounts} (${s.fromAmountsRight}) | ${s.removedChecked ? `${s.removedCaught}/${s.removedChecked}` : '—'} |`,
    )
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------------------------------------
// The paid endpoint

let calls = 0
async function askWorker(sample: TableSample, saved: string): Promise<TableStructure> {
  const path = join(OUT, 'answers', `${saved}.json`)
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8')) as TableStructure
  // Every attempt counts, answered or not: `calls.log` holds one line per request sent.
  const log = join(OUT, 'calls.log')
  const spent = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).length : 0
  if (spent + 1 > CALL_BUDGET) throw new Error(`call budget reached (${spent})`)
  appendFileSync(log, `${saved}\n`)
  calls++
  const response = await fetch(WORKER, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' }, body: JSON.stringify({ ...sample, reading: 'first' }) })
  if (!response.ok) throw new Error(`worker ${response.status}`)
  const { structure } = (await response.json()) as { structure: TableStructure }
  writeFileSync(path, JSON.stringify(structure))
  return structure
}

/** A structure answered for one file, moved to another file of the same layout (same title block and footer length). */
function moveTo(answer: TableStructure, from: Export, to: Export): TableStructure {
  const footer = (from.structure.last_data_row - answer.last_data_row) // rows the answer left out at the end, kept
  // The product is the file's own: the reference file is an account, and kinds follow the product.
  return { ...answer, last_data_row: to.structure.last_data_row - footer, product: to.structure.product, example_kinds: [] }
}

// ---------------------------------------------------------------------------------------------

test.skipIf(!existsSync(DEMO))('lists of transactions read back against the parsers', async () => {
  mkdirSync(join(OUT, 'answers'), { recursive: true })
  product = await loadProduct()
  const accounts = await readTruth()
  const report: string[] = [`# Table lab: ${accounts.length} accounts and cards, ${accounts.reduce((total, account) => total + account.rows.length, 0)} movements`, '']
  const modes: ('rules' | 'oracle' | 'ai')[] = AI ? ['rules', 'oracle', 'ai'] : ['rules', 'oracle']
  const confusion = { rules: new Map<string, number>(), oracle: new Map<string, number>(), ai: new Map<string, number>(), kinds: new Map<string, number>() }
  const byLayout = { rules: new Map<string, Score>(), oracle: new Map<string, Score>(), ai: new Map<string, Score>() }
  const byBank = { rules: new Map<string, Score>(), oracle: new Map<string, Score>(), ai: new Map<string, Score>() }
  const aiKinds = { rules: zero(), ai: zero() }
  let productsRight = 0
  let productsAsked = 0
  let aiLastDigits = 0
  const structureNotes: string[] = []

  for (const layout of LAYOUTS) {
    mkdirSync(join(OUT, layout.id), { recursive: true })
    const files = accounts.map((account) => ({ account, files: layout.make(account) }))
    for (const { files: list } of files) for (const file of list) writeFileSync(join(OUT, layout.id, file.name), file.data)

    let answer: { structure: TableStructure; from: Export } | undefined
    if (AI) {
      const reference = files.find(({ account }) => account.bank === 'bac' && account.product === 'bank-account')?.files[0] ?? files[0].files[0]
      let sample: TableSample | undefined
      await product.readTable(new File([reference.data], reference.name), {
        seed: 11,
        structure: async (given: TableSample) => {
          sample = given
          return reference.structure
        },
      })
      if (sample) {
        try {
          answer = { structure: await askWorker(sample, layout.id), from: reference }
          const fields = ['header_rows', 'first_data_row', 'last_data_row', 'date_column', 'date_order', 'description_columns', 'amounts', 'decimal_mark', 'currency_column', 'file_currency', 'balance_column', 'reference_column', 'kind_column', 'product'] as const
          const differing = fields.filter((field) => JSON.stringify(answer?.structure[field]) !== JSON.stringify(reference.structure[field]))
          structureNotes.push(`- ${layout.id}: ${differing.length === 0 ? 'every field as true' : `differs in ${differing.join(', ')}`}`)
        } catch (error) {
          structureNotes.push(`- ${layout.id}: no answer (${error instanceof Error ? error.message : 'error'})`)
        }
      }
    }

    for (const mode of modes) {
      for (const { account, files: list } of files) {
        for (const file of list) {
          let s: Score
          let statements: ParsedStatement[] = []
          try {
            if (mode === 'ai' && !answer) throw new Error('no answer for this layout')
            const rows = await product.openTable(file.data, file.name)
            const printsCurrency = product.applyStructure(rows, file.structure).currencyFromAmounts === undefined
            // One answer per layout cannot carry the currency another file's title names: those files are not scored.
            if (mode === 'ai' && answer && printsCurrency && file.structure.file_currency && file.structure.file_currency !== answer.from.structure.file_currency) continue
            const moved = mode === 'ai' && answer ? moveTo(answer.structure, answer.from, file) : undefined
            const ask = moved ? async () => moved : stub(file, mode === 'oracle' ? oracleKinds(account.rows) : 'none')
            statements = await product.readTable(new File([file.data], file.name), { structure: ask, seed: 5 })
            s = score(file.rows, statements, confusion[mode], account.bank)
            const applied = product.applyStructure(rows, moved ?? file.structure)
            if (applied.currencyFromAmounts) {
              s.fromAmounts = 1
              s.fromAmountsRight = file.rows.every((row) => row.currency === applied.currencyFromAmounts) ? 1 : 0
            }
            s.swapped = applied.dateOrderSwapped ? 1 : 0
            s.turned = applied.directionsTurned ? 1 : 0
            s.evidence[applied.signEvidence]++
            s.directionControl = statements.some((statement) => statement.controls.some((control) => control.label === 'direction')) ? 1 : 0
            if (mode === 'ai' && applied.signEvidence !== 'columns' && (s.matched < s.truth || applied.signEvidence === 'none' || applied.signEvidence === 'counts')) {
              const credits = file.rows.filter((row) => row.direction === 'in').length
              structureNotes.push(
                `- ${layout.id} ${file.name}: sign by ${applied.signEvidence}${applied.directionsTurned ? ', turned' : ''}; ${s.matched}/${s.truth} rows right; ${file.rows.length - credits} debits and ${credits} credits in truth`,
              )
            }
          } catch {
            s = { ...zero(), files: 1, truth: file.rows.length, errors: 1 }
          }
          if (mode === 'rules' && file.checked) {
            const removed = withoutOneRow(file)
            if (removed) {
              s.removedChecked = 1
              const shorter = { ...file, structure: { ...file.structure, last_data_row: file.structure.last_data_row - 1 } }
              const again = await product.readTable(new File([removed], file.name), { structure: stub(shorter, 'none'), seed: 5 }).catch(() => [])
              s.removedCaught = again.some((statement: ParsedStatement) => statement.controls.some((control) => control.expected !== control.actual)) ? 1 : 0
            }
          }
          byLayout[mode].set(layout.id, add(byLayout[mode].get(layout.id) ?? zero(), s))
          byBank[mode].set(account.bank, add(byBank[mode].get(account.bank) ?? zero(), s))
        }
      }
    }
  }

  // What the amounts of each account in each currency look like (counts only): the evidence behind `currencyFromAmounts`.
  const amountsTable: string[] = [
    '### Amounts per account and currency (one file each in the per-currency layouts)',
    '',
    '| file | rows | median of absolute amounts | share with cents other than zero | read from amounts as |',
    '|---|---|---|---|---|',
  ]
  for (const account of accounts) {
    for (const currency of ['CRC', 'USD'] as const) {
      const group = account.rows.filter((row) => row.currency === currency).map(cents)
      if (group.length === 0) continue
      const sorted = [...group].sort((a, b) => a - b)
      const middle = Math.floor(sorted.length / 2)
      const median = (sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2) / 100
      const share = group.filter((amount) => amount % 100 !== 0).length / group.length
      const read = product.currencyFromAmounts(group)
      amountsTable.push(`| ${account.label}-${currency} | ${group.length} | ${median.toFixed(2)} | ${(100 * share).toFixed(0)}% | ${read}${read === currency ? '' : ' (wrong)'} |`)
    }
  }

  // The page's way: every file of one bank read in turn with one shared structure call (so answers are reused),
  // the statements merged, and the merge compared with the PDFs' own. Scores per file cannot see an account
  // that took another file's digits; this can.
  const sequence: string[] = [
    '### Files of one bank read in sequence and merged, against the PDFs\' merge (true structures, reuse on)',
    '',
    '| layout | bank | files | structure calls | rows after merge | accounts | purchases | spending ₡ | spending $ |',
    '|---|---|---|---|---|---|---|---|---|',
  ]
  for (const layout of LAYOUTS) {
    for (const bank of [...new Set(accounts.map((account) => account.bank))]) {
      const own = accounts.filter((account) => account.bank === bank)
      let current: Export | undefined
      let asked = 0
      const ask: Ask = async (sample) => {
        asked++
        if (!current) throw new Error('no file')
        // A file that prints no currency gets the model's fallback, colones, as the real answers gave it.
        const answer = await stub(current, 'none')(sample)
        const opened = await product.openTable(current.data, current.name)
        return product.applyStructure(opened, current.structure).currencyFromAmounts ? { ...answer, file_currency: 'CRC' } : answer
      }
      const statements: ParsedStatement[] = []
      let files = 0
      for (const account of own) {
        for (const file of layout.make(account)) {
          current = file
          files++
          statements.push(...(await product.readTable(new File([file.data], file.name), { structure: ask, seed: 5 }).catch(() => [])))
        }
      }
      const merged = product.mergeStatements(statements)
      const truth = own.flatMap((account) => account.rows)
      const purchases = (rows: readonly Transaction[]) => rows.filter((row) => row.kind === 'purchase').length
      const spending = (rows: readonly Transaction[], currency: Currency) =>
        rows.filter((row) => row.currency === currency && row.direction === 'out').reduce((total, row) => total + Math.round(row.amount * 100), 0)
      const share = (currency: Currency) => percent(spending(merged.transactions, currency), spending(truth, currency))
      sequence.push(
        `| ${layout.id} | ${bank} | ${files} | ${asked} | ${merged.transactions.length}/${truth.length} | ${merged.accounts.length}/${own.length} | ${purchases(merged.transactions)}/${purchases(truth)} | ${share('CRC')} | ${share('USD')} |`,
      )
    }
  }

  // Kinds with the AI's own example kinds: one paid call per account, on the first layout.
  if (AI) {
    const layout = LAYOUTS[0]
    for (const account of accounts) {
      const file = layout.make(account)[0]
      let sample: TableSample | undefined
      await product.readTable(new File([file.data], file.name), { seed: 13, structure: async (given: TableSample) => ((sample = given), file.structure) })
      if (!sample) continue
      let answered: TableStructure
      try {
        answered = await askWorker(sample, `kinds-${account.label}`)
      } catch (error) {
        structureNotes.push(`- kinds for ${account.label}: no answer (${error instanceof Error ? error.message : 'error'})`)
        continue
      }
      if (answered.product === account.product) productsRight++
      productsAsked++
      const withKinds = async () => ({ ...file.structure, example_kinds: answered.example_kinds })
      const rules = await product.readTable(new File([file.data], file.name), { structure: stub(file, 'none'), seed: 13 })
      const ai = await product.readTable(new File([file.data], file.name), { structure: withKinds, seed: 13 })
      aiKinds.rules = add(aiKinds.rules, score(file.rows, rules, new Map()))
      aiKinds.ai = add(aiKinds.ai, score(file.rows, ai, confusion.kinds, account.bank))
      aiLastDigits += answered.account_last_digits === account.digits ? 1 : 0
    }
  }

  for (const mode of modes) {
    report.push(table(`By layout, ${mode}`, [...byLayout[mode]]), '', table(`By bank, ${mode}`, [...byBank[mode]]), '')
  }
  if (AI) report.push(table('Kinds on L1 per account: rules only, then rules with the AI example kinds', [['rules', aiKinds.rules], ['rules + AI examples', aiKinds.ai]]), '')
  if (AI) report.push(`AI answers per account on L1: product right ${productsRight}/${productsAsked}; last four digits right ${aiLastDigits}/${productsAsked}.`, '')
  if (AI) report.push('### The AI structure per layout, against the true one', '', ...structureNotes, '')
  report.push(...amountsTable, '', ...sequence, '')
  for (const mode of [...modes, ...(AI ? (['kinds'] as const) : [])]) {
    const top = [...confusion[mode]].sort((a, b) => b[1] - a[1]).slice(0, 15)
    report.push(`### Kinds confused, ${mode === 'kinds' ? 'L1 with the AI example kinds' : mode} (truth → read, count)`, '', ...top.map(([pair, count]) => `- ${pair}: ${count}`), '')
  }
  report.push(`Paid calls this run: ${calls}; answers saved: ${readdirSync(join(OUT, 'answers')).length}.`)
  writeFileSync(join(OUT, 'report.md'), report.join('\n'))
  console.log(report.join('\n'))
})
