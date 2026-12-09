// Shared pieces of the compatibility-mode experiment: text rendering of the pdf.js lines, masking,
// name replacement, the extraction schema and prompt, the OpenRouter call and the scorer.
// Holds no statement data; everything it reads and writes lives under demo-data/ and artifacts/tmp/compat-lab/.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ParsedStatement, Transaction } from '../../src/domain/types.ts'

export const ROOT = join(import.meta.dirname, '../..')
export const OUT = join(ROOT, 'artifacts/tmp/compat-lab')

/** The shape `src/parser/extract.ts` produces, as dumped by truth.test.ts. */
export interface PdfItem {
  text: string
  x: number
  width: number
}
export interface PdfLine {
  page: number
  y: number
  items: PdfItem[]
  text: string
}

export interface Truth {
  id: string
  path: string
  statements: ParsedStatement[]
}

export function readTruth(id: string): Truth {
  return JSON.parse(readFileSync(join(OUT, 'truth', `${id}.json`), 'utf8')) as Truth
}

export function readLines(id: string): PdfLine[] {
  return JSON.parse(readFileSync(join(OUT, 'lines', `${id}.json`), 'utf8')) as PdfLine[]
}

// ---------------------------------------------------------------------------------------------
// Device route renderers

/** PDF points per character column: 600-point pages become about 140 columns. */
const POINTS_PER_COLUMN = 4.2

/** Layout-preserving plain text: each item starts at the column its x position maps to. One string per page. */
export function layoutPages(lines: PdfLine[]): string[] {
  const pages: string[][] = []
  for (const line of lines) {
    let row = ''
    for (const item of line.items) {
      const column = Math.round(item.x / POINTS_PER_COLUMN)
      row += row.length < column ? ' '.repeat(column - row.length) : row.length > 0 ? ' ' : ''
      row += item.text
    }
    ;(pages[line.page - 1] ??= []).push(row.trimEnd())
  }
  return pages.map((rows) => dropCommonIndent(rows).join('\n'))
}

function dropCommonIndent(rows: string[]): string[] {
  const indent = Math.min(...rows.filter((row) => row.trim()).map((row) => row.length - row.trimStart().length))
  return Number.isFinite(indent) && indent > 0 ? rows.map((row) => row.slice(indent)) : rows
}

/**
 * Markdown: runs of two or more consecutive lines with three or more items become a table whose
 * columns are the merged x-extents of their items; every other line stays plain text. One string per page.
 */
export function markdownPages(lines: PdfLine[]): string[] {
  const byPage: PdfLine[][] = []
  for (const line of lines) (byPage[line.page - 1] ??= []).push(line)
  return byPage.map((pageLines) => {
    const out: string[] = []
    let block: PdfLine[] = []
    const flush = () => {
      if (block.length >= 2) out.push(...table(block))
      else out.push(...block.map((line) => line.text))
      block = []
    }
    for (const line of pageLines) {
      if (line.items.length >= 3) block.push(line)
      else {
        flush()
        out.push(line.text)
      }
    }
    flush()
    return out.join('\n')
  })
}

/**
 * Columns from the coordinates: amounts are right-aligned, so they cluster by right edge; a text item
 * that ends near an amount column (its header) joins it; other text clusters by left edge.
 */
function table(block: PdfLine[]): string[] {
  const TOLERANCE = 8
  const isNumber = (text: string) => /^[(-]?[\d.,]*\d[\d.,]*[-)]?$/.test(text) && /[.,]\d{2}[-)]?$/.test(text)
  const cluster = (positions: number[]) => {
    const groups: number[][] = []
    for (const position of [...positions].sort((a, b) => a - b)) {
      const last = groups.at(-1)
      if (last && position - last[last.length - 1] <= TOLERANCE) last.push(position)
      else groups.push([position])
    }
    return groups.map((group) => group.reduce((sum, value) => sum + value, 0) / group.length)
  }
  const items = block.flatMap((line) => line.items)
  const right = cluster(items.filter((item) => isNumber(item.text)).map((item) => item.x + item.width))
  const rightOf = (item: PdfItem) => right.findIndex((edge) => edge >= item.x - 4 && edge <= item.x + item.width + 25)
  const left = cluster(items.filter((item) => !isNumber(item.text) && rightOf(item) === -1).map((item) => item.x))
  const columns = [...right.map((edge) => ({ kind: 'R', at: edge - 30 })), ...left.map((edge) => ({ kind: 'L', at: edge }))].sort((a, b) => a.at - b.at)
  if (columns.length < 3) return block.map((line) => line.text)
  const columnOf = (item: PdfItem) => {
    if (isNumber(item.text) || rightOf(item) !== -1) {
      const edge = item.x + item.width
      const index = right.reduce((best, value, at) => (Math.abs(value - edge) < Math.abs(right[best] - edge) ? at : best), 0)
      return columns.findIndex((column) => column.kind === 'R' && column.at === right[index] - 30)
    }
    const index = left.reduce((best, value, at) => (Math.abs(value - item.x) < Math.abs(left[best] - item.x) ? at : best), 0)
    return columns.findIndex((column) => column.kind === 'L' && column.at === left[index])
  }
  const rows = block.map((line) => {
    const cells: string[] = columns.map(() => '')
    for (const item of line.items) {
      const index = Math.max(0, columnOf(item))
      cells[index] = cells[index] ? `${cells[index]} ${item.text}` : item.text
    }
    return `| ${cells.map((text) => text.replace(/\|/g, '/')).join(' | ')} |`
  })
  return ['', rows[0], `|${columns.map(() => '---').join('|')}|`, ...rows.slice(1), '']
}

export function joinPages(pages: string[]): string {
  return pages.map((page, index) => `=== Page ${index + 1} ===\n${page}`).join('\n\n')
}

// ---------------------------------------------------------------------------------------------
// Masking: what the product would also mask on the device before sending text

const DATE_LIKE = /^(?:\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{4})$/

export interface Masked {
  text: string
  replacements: number
}

export function maskIdentifiers(input: string): Masked {
  let replacements = 0
  const keepLast4 = (match: string) => {
    replacements++
    return `···${match.replace(/\D/g, '').slice(-4)}`
  }
  let text = input.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, () => {
    replacements++
    return '[email]'
  })
  // IBAN, with or without spaces.
  text = text.replace(/\bCR ?\d{2}(?:[ -]?\d){16,20}\b/gi, keepLast4)
  // Card numbers the bank already masks in part (`4111-22XX-XXXX-1234`, `************1234`).
  text = text.replace(/(?<![\w])[\dXx*•]{4}[ -]?[\dXx*•]{2,6}[ -]?[\dXx*•]{0,6}[ -]?[Xx*•][\dXx*•]*\d{4}\b/g, keepLast4)
  // Account, card, identity and reference numbers: eight or more digits, single dashes allowed.
  text = text.replace(/(?<![\d.,])\d(?:-?\d){7,}(?![\d]|[.,]\d)/g, (match) => (DATE_LIKE.test(match) ? match : keepLast4(match)))
  // Phone numbers written as two groups of four (`8888 8888`, `+506 2222-3333`).
  text = text.replace(/(?<![\d.,])(?:\+?506[ -]?)?[2-8]\d{3}[ -]\d{4}(?![\d]|[.,]\d)/g, () => {
    replacements++
    return '[phone]'
  })
  return { text, replacements }
}

// ---------------------------------------------------------------------------------------------
// Name replacement (this experiment only): holder, cardholders and people named as counterparties

const STOPWORDS = new Set(['DEL', 'LOS', 'LAS', 'SAN', 'SANTA', 'VAN', 'VON', 'MARIA'])
const CONSONANTS = 'BCDFGLMNPRSTVZ'
const VOWELS = 'AEIOU'

function hash(text: string): number {
  let value = 2166136261
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0
  return value
}

function inventWord(word: string, taken: Set<string>): string {
  for (let salt = 0; ; salt++) {
    let seed = hash(`${word}:${salt}`)
    let fake = ''
    for (let index = 0; index < word.length; index++) {
      const pool = index % 2 === 0 ? CONSONANTS : VOWELS
      fake += pool[seed % pool.length]
      seed = Math.floor(seed / pool.length) || hash(fake + salt)
    }
    if (!taken.has(fake)) {
      taken.add(fake)
      return fake
    }
  }
}

function asciiUpper(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
}

export interface NameMap {
  words: Map<string, string>
}

/** Every word of length 3+ of the people the truth names, mapped to an invented word of the same length. */
export function buildNameMap(statements: ParsedStatement[]): NameMap {
  const names: string[] = []
  for (const statement of statements) {
    if (statement.holderName) names.push(statement.holderName)
    for (const row of statement.transactions) {
      if (row.cardholder) names.push(row.cardholder)
      if (row.counterparty && !row.counterparty.organisation) names.push(row.counterparty.name)
    }
  }
  const real = new Set(names.flatMap((name) => asciiUpper(name).split(/[^A-Z]+/)).filter((word) => word.length >= 3 && !STOPWORDS.has(word)))
  const taken = new Set(real)
  const words = new Map<string, string>()
  for (const word of [...real].sort((a, b) => b.length - a.length || a.localeCompare(b))) words.set(word, inventWord(word, taken))
  return { words }
}

const LETTER_CLASS: Record<string, string> = { A: '[AÁÀÄaáàä]', E: '[EÉÈËeéèë]', I: '[IÍÌÏiíìï]', O: '[OÓÒÖoóòö]', U: '[UÚÙÜuúùü]', N: '[NÑnñ]' }

export function replaceNames(text: string, map: NameMap): string {
  let out = text
  for (const [word, fake] of map.words) {
    const pattern = [...word].map((char) => LETTER_CLASS[char] ?? `[${char}${char.toLowerCase()}]`).join('')
    out = out.replace(new RegExp(`(?<!\\p{L})${pattern}(?!\\p{L})`, 'gu'), (match) =>
      match === match.toUpperCase() ? fake : match[0] === match[0].toUpperCase() ? fake[0] + fake.slice(1).toLowerCase() : fake.toLowerCase(),
    )
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Extraction schema and prompt

export const KINDS = [
  'purchase',
  'refund',
  'card-payment',
  'points-redemption',
  'interest',
  'fee',
  'tax',
  'sinpe-movil',
  'transfer',
  'payroll',
  'cash-withdrawal',
  'other',
] as const

export type Shape = 'verbose' | 'compact'

const nullableString = { type: ['string', 'null'] }
const nullableNumber = { type: ['number', 'null'] }

const BALANCE = {
  type: 'object',
  additionalProperties: false,
  required: ['account_last_digits', 'currency', 'opening_balance', 'closing_balance', 'total_out', 'total_in'],
  properties: {
    account_last_digits: nullableString,
    currency: { type: 'string', enum: ['CRC', 'USD'] },
    opening_balance: nullableNumber,
    closing_balance: nullableNumber,
    total_out: nullableNumber,
    total_in: nullableNumber,
  },
}

const ROW = {
  type: 'object',
  additionalProperties: false,
  required: ['date', 'amount', 'currency', 'direction', 'kind', 'description', 'counterparty', 'memo', 'card_last_digits', 'place', 'account_last_digits'],
  properties: {
    date: { type: 'string' },
    amount: { type: 'number' },
    currency: { type: 'string', enum: ['CRC', 'USD'] },
    direction: { type: 'string', enum: ['out', 'in'] },
    kind: { type: 'string', enum: KINDS },
    description: { type: 'string' },
    counterparty: nullableString,
    memo: nullableString,
    card_last_digits: nullableString,
    place: nullableString,
    account_last_digits: nullableString,
  },
}

export const COMPACT_FIELDS = ['date', 'amount', 'currency', 'direction', 'kind', 'description', 'counterparty', 'memo', 'card_last_digits', 'place', 'account_last_digits'] as const

export function schema(shape: Shape): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['statements'],
    properties: {
      statements: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['bank_name', 'statement_kind', 'period_start', 'period_end', 'holder', 'balances', 'rows'],
          properties: {
            bank_name: { type: 'string' },
            statement_kind: { type: 'string', enum: ['credit-card', 'bank-account', 'other'] },
            period_start: nullableString,
            period_end: { type: 'string' },
            holder: nullableString,
            balances: { type: 'array', items: BALANCE },
            rows: shape === 'verbose' ? { type: 'array', items: ROW } : { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
  }
}

export function systemPrompt(shape: Shape): string {
  const rowRule =
    shape === 'verbose'
      ? '- `rows`: one object per movement, in the order printed.'
      : `- \`rows\`: one string per movement, in the order printed, with these fields joined by \`|\` and an empty field for an unknown value: ${COMPACT_FIELDS.join('|')}. Write a \`|\` inside a description as \`/\`. Example: \`2026-03-04|12500.00|CRC|out|purchase|SUPER EJEMPLO SAN JOSE|||1234|SAN JOSE|1234\`.`
  return `You read bank and credit card statements from Costa Rican banks and return their data as JSON that matches the schema. The input is one statement file: its text, converted from the PDF, or images of its pages.

Statements
- One file can hold several statements (a credit card and one or more accounts, or several accounts). Return one entry per product. Accounts the statement lists together under one cut date with their own movement tables are separate entries.
- \`bank_name\`: the issuing bank as printed. \`statement_kind\`: credit-card for a card, bank-account for a savings or current account.
- \`period_start\` and \`period_end\`: ISO dates (YYYY-MM-DD). For a card, period_end is the cut date (fecha de corte). period_start is null when not printed.
- \`holder\`: the account holder's name as printed, or null.
- \`balances\`: one entry per account (or card) and currency, with the numbers exactly as the statement prints them, null when not printed. Do not compute them. Account: opening_balance (saldo anterior/inicial), closing_balance (saldo final/actual), total_out (total débitos/retiros), total_in (total créditos/depósitos). Card: opening_balance (saldo anterior), closing_balance (saldo al corte), total_out (total compras/débitos del periodo), total_in (total pagos/créditos). \`account_last_digits\`: the last four digits of that account or card.

Movements
- Include every movement row the statement lists: purchases, payments, deposits, transfers, SINPE, withdrawals, interest, commissions, taxes, refunds, adjustments, insurance charges. On a card, also include each non-zero line of the interest section (Monto por intereses…, Reversión de intereses…) as an interest row dated on the cut date. Do not include totals, subtotals, opening or closing balance lines, rate tables, installment-plan summaries, rewards summaries or advertising.
- \`date\`: ISO date of the row's own date column (the posting date when there is one); ignore other dates written inside the description. When a row prints no year, take it from the statement period: a December row in a statement that ends in January belongs to the previous year.
- \`amount\`: positive, as printed, with a decimal point and no thousands separator. When a card row prints its amount split into a principal column and an interest column of the same currency, the amount is their sum. \`currency\`: CRC for colones (₡, CRC, colones), USD for dollars. On a card that prints a colones column and a dollars column, the currency is the column the amount sits in.
- \`direction\`: out when money leaves the account or a card's debt grows (purchases, withdrawals, interest, commissions, taxes, outgoing transfers); in when money enters the account or a card's debt falls (deposits, incoming transfers, payments to the card, refunds, reversals). A negative amount or a trailing minus on a card is in.
- \`kind\`: purchase (card or debit-card purchase), refund (credit that undoes a purchase), card-payment (payment received by a card, or a payment to a card leaving an account), points-redemption (rewards credited to a card), interest (interest charged or earned), fee (commissions, charges and the IVA on them), tax (IVA or other tax billed next to a purchase), sinpe-movil (SINPE Móvil either way), transfer (other account-to-account transfers), payroll (salary, quincena, planilla, aguinaldo), cash-withdrawal (ATM or teller withdrawal), other (anything else).
- \`description\`: the row's description exactly as printed, single spaces. \`counterparty\`: the person or company on the other side of a transfer or SINPE when the row names them, else null. \`memo\`: the free-text note of a transfer, else null. \`card_last_digits\`: the card a row is printed under, else null. \`place\`: the city or country column of a card purchase, else null. \`account_last_digits\`: the account or card the row belongs to, matching \`balances\`.
${rowRule}

Some numbers are masked as ···1234 (only the last four digits kept) and some names may be invented: copy them as given. Never invent a row that is not printed.`
}

// ---------------------------------------------------------------------------------------------
// Output parsing

export interface OutRow {
  date: string
  amount: number
  currency: string
  direction: string
  kind: string
  description: string
  counterparty: string | null
  memo: string | null
  card_last_digits: string | null
  place: string | null
  account_last_digits: string | null
}

export interface OutBalance {
  account_last_digits: string | null
  currency: string
  opening_balance: number | null
  closing_balance: number | null
  total_out: number | null
  total_in: number | null
}

export interface OutStatement {
  bank_name: string
  statement_kind: string
  period_start: string | null
  period_end: string
  holder: string | null
  balances: OutBalance[]
  rows: OutRow[]
}

/** Turns compact pipe rows into objects; counts rows that do not have the expected number of fields. */
export function normalizeOutput(output: unknown, shape: Shape): { statements: OutStatement[]; badRows: number } {
  const statements = ((output as { statements?: unknown[] })?.statements ?? []) as (Omit<OutStatement, 'rows'> & { rows: unknown[] })[]
  let badRows = 0
  const result = statements.map((statement) => ({
    ...statement,
    rows: (statement.rows ?? []).flatMap((row): OutRow[] => {
      if (shape === 'verbose') return [row as OutRow]
      const fields = String(row).split('|')
      if (fields.length !== COMPACT_FIELDS.length) badRows++
      if (fields.length < 5) return []
      const value = (index: number) => (fields[index]?.trim() ? fields[index].trim() : null)
      return [
        {
          date: fields[0].trim(),
          amount: Number(fields[1].replace(/[^\d.-]/g, '')),
          currency: fields[2].trim(),
          direction: fields[3].trim(),
          kind: fields[4].trim(),
          description: value(5) ?? '',
          counterparty: value(6),
          memo: value(7),
          card_last_digits: value(8),
          place: value(9),
          account_last_digits: value(fields.length - 1 >= 10 ? 10 : -1),
        },
      ]
    }),
  }))
  return { statements: result, badRows }
}

// ---------------------------------------------------------------------------------------------
// OpenRouter

export interface ModelConfig {
  effort: 'none' | 'minimal' | 'low'
  temperature: boolean
}

/** Lowest reasoning effort each model accepts, and whether its private endpoints take `temperature`. */
export const MODELS: Record<string, ModelConfig> = {
  'z-ai/glm-5.3-flash': { effort: 'minimal', temperature: true },
  'qwen/qwen4-35b-a3b': { effort: 'none', temperature: true },
  'deepseek/deepseek-v4.1-flash': { effort: 'none', temperature: true },
  'openai/gpt-6-luna': { effort: 'none', temperature: false },
  'anthropic/claude-haiku-5.5': { effort: 'none', temperature: false },
  'google/gemini-3.1-flash-lite': { effort: 'none', temperature: true },
  'mistralai/mistral-small-2603': { effort: 'none', temperature: true },
  'google/gemini-4-hydrogen': { effort: 'minimal', temperature: true },
}

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'file'; file: { filename: string; file_data: string } }

export interface CallRequest {
  model: string
  system: string
  user: string | ContentPart[]
  shape: Shape
  maxTokens: number
  plugins?: unknown[]
}

export interface CallResult {
  ok: boolean
  error: string | null
  output: unknown
  finishReason: string | null
  provider: string | null
  promptTokens: number
  completionTokens: number
  cost: number
  seconds: number
  annotations?: unknown
}

export async function callOpenRouter(apiKey: string, request: CallRequest): Promise<CallResult> {
  const config = MODELS[request.model] ?? { effort: 'none', temperature: true }
  const body = {
    model: request.model,
    messages: [
      { role: 'system', content: request.system },
      { role: 'user', content: request.user },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'statement', strict: true, schema: schema(request.shape) } },
    provider: { data_collection: 'deny', zdr: true, require_parameters: true },
    reasoning: { effort: config.effort, exclude: true },
    ...(config.temperature ? { temperature: 0 } : {}),
    max_tokens: request.maxTokens,
    usage: { include: true },
    ...(request.plugins ? { plugins: request.plugins } : {}),
  }
  const started = performance.now()
  const result: CallResult = { ok: false, error: null, output: null, finishReason: null, provider: null, promptTokens: 0, completionTokens: 0, cost: 0, seconds: 0 }
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'x-title': 'BAC Wrapped compat lab' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(420_000),
    })
    const text = await response.text()
    result.seconds = (performance.now() - started) / 1000
    let payload: Payload | null = null
    try {
      payload = JSON.parse(text) as Payload
    } catch {
      result.error = `HTTP ${response.status}: response is not JSON`
      return result
    }
    result.cost = typeof payload.usage?.cost === 'number' ? payload.usage.cost : 0
    result.promptTokens = payload.usage?.prompt_tokens ?? 0
    result.completionTokens = payload.usage?.completion_tokens ?? 0
    result.provider = payload.provider ?? null
    if (!response.ok || payload.error) {
      result.error = `HTTP ${response.status}: ${String(payload.error?.message ?? 'error').slice(0, 300)}`
      return result
    }
    const choice = payload.choices?.[0]
    result.finishReason = choice?.finish_reason ?? null
    result.annotations = choice?.message?.annotations
    const content = choice?.message?.content ?? ''
    try {
      result.output = JSON.parse(content.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''))
      result.ok = true
    } catch {
      result.error = `content is not JSON (finish ${result.finishReason}, ${content.length} chars)`
    }
  } catch (error) {
    result.seconds = (performance.now() - started) / 1000
    result.error = `fetch failed: ${error instanceof Error ? error.message : 'unknown'}`
  }
  return result
}

interface Payload {
  provider?: string
  error?: { message?: unknown }
  choices?: { finish_reason?: string; message?: { content?: string; annotations?: unknown } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: unknown }
}

// ---------------------------------------------------------------------------------------------
// Scoring

const COARSE: Record<string, string> = {
  purchase: 'spend',
  refund: 'spend',
  'card-payment': 'card-payment',
  'points-redemption': 'other',
  interest: 'charges',
  fee: 'charges',
  tax: 'charges',
  'sinpe-movil': 'transfer',
  transfer: 'transfer',
  payroll: 'transfer',
  'cash-withdrawal': 'cash',
  other: 'other',
}

const cents = (amount: number) => Math.round(Math.abs(amount) * 100)

function rowKey(date: string, amount: number, currency: string, direction: string): string {
  return `${date}|${cents(amount)}|${currency}|${direction}`
}

function looseKey(amount: number, currency: string): string {
  return `${cents(amount)}|${currency}`
}

const last4Of = (accountId: string) => accountId.replace(/\D/g, '').slice(-4)

const BANK_WORDS: Record<string, RegExp> = {
  bac: /\bBAC\b|CREDOMATIC/i,
  bcr: /\bBCR\b|COSTA RICA/i,
  promerica: /PROMERICA/i,
  davibank: /DAVIBANK|SCOTIA/i,
  davivienda: /DAVIVIENDA/i,
  bn: /NACIONAL|\bBN\b/i,
}

export interface Score {
  truthRows: number
  outRows: number
  matched: number
  recall: number
  precision: number
  /** Matched only after ignoring the date: wrong day or year. */
  dateErrors: number
  /** Same date, amount and currency with the other direction. */
  signErrors: number
  /** Output rows that match no truth row even loosely: invented, merged, split or misread. */
  unmatchedOut: number
  kindExact: number
  kindCoarse: number
  descriptionExact: number
  counterpartyRight: number
  counterpartyTotal: number
  fields: { bank: number; kind: number; periodEnd: number; digits: number; holder: number; count: number }
  /** Truth's printed totals that appear in the answer's balances for the same currency. */
  totalsFound: number
  totalsTotal: number
  /** Every balance entry with printed totals agrees with the answer's own rows (what the client can check). */
  selfCheck: boolean
  /** The answer's totals are the printed ones and its rows add up to them. */
  reconciled: boolean
  statementsOut: number
  statementsTruth: number
}

const norm = (text: string | null | undefined) => asciiUpper(text ?? '').replace(/[^A-Z0-9]+/g, ' ').trim()

export function score(truth: Truth, statements: OutStatement[], names: NameMap): Score {
  const truthRows = truth.statements.flatMap((statement) => statement.transactions)
  const outRows = statements.flatMap((statement) => statement.rows)
  const pool = new Map<string, Transaction[]>()
  for (const row of truthRows) {
    const key = rowKey(row.date, row.amount, row.currency, row.direction)
    pool.set(key, [...(pool.get(key) ?? []), row])
  }
  const matchedPairs: [OutRow, Transaction][] = []
  const leftovers: OutRow[] = []
  for (const row of outRows) {
    const key = rowKey(row.date, row.amount, row.currency, row.direction)
    const candidates = pool.get(key)
    if (candidates?.length) {
      // Prefer the candidate with the same description, so kinds and names are compared with the right row.
      const index = Math.max(0, candidates.findIndex((candidate) => norm(replaceNames(candidate.description, names)) === norm(row.description)))
      matchedPairs.push([row, candidates.splice(index, 1)[0]])
    } else leftovers.push(row)
  }
  const unmatchedTruth = [...pool.values()].flat()
  const loosePool = new Map<string, Transaction[]>()
  for (const row of unmatchedTruth) {
    const key = looseKey(row.amount, row.currency)
    loosePool.set(key, [...(loosePool.get(key) ?? []), row])
  }
  let dateErrors = 0
  let signErrors = 0
  let unmatchedOut = 0
  for (const row of leftovers) {
    const candidates = loosePool.get(looseKey(row.amount, row.currency))
    const candidate = candidates?.[0]
    if (!candidate) unmatchedOut++
    else {
      candidates.shift()
      if (candidate.direction !== row.direction) signErrors++
      else dateErrors++
    }
  }

  let counterpartyTotal = 0
  let counterpartyRight = 0
  for (const [out, real] of matchedPairs) {
    if (!real.counterparty) continue
    counterpartyTotal++
    const expected = norm(replaceNames(real.counterparty.name, names))
    const got = norm(out.counterparty)
    if (got && (got === expected || got.startsWith(expected) || expected.startsWith(got))) counterpartyRight++
  }

  // Statement fields: each truth statement against the answer's statement of the same kind and closest period end.
  const fields = { bank: 0, kind: 0, periodEnd: 0, digits: 0, holder: 0, count: truth.statements.length }
  const used = new Set<OutStatement>()
  for (const real of truth.statements) {
    const candidate =
      statements.find((statement) => !used.has(statement) && statement.statement_kind === real.kind && statement.period_end === real.statementDate) ??
      statements.find((statement) => !used.has(statement) && statement.statement_kind === real.kind) ??
      statements.find((statement) => !used.has(statement))
    if (!candidate) continue
    used.add(candidate)
    if (BANK_WORDS[real.bank]?.test(candidate.bank_name)) fields.bank++
    if (candidate.statement_kind === real.kind) fields.kind++
    if (candidate.period_end === real.statementDate) fields.periodEnd++
    const realDigits = new Set(real.accounts.map((account) => last4Of(account.id)))
    const gotDigits = new Set(candidate.balances.map((balance) => (balance.account_last_digits ?? '').replace(/\D/g, '').slice(-4)))
    if ([...realDigits].some((digits) => gotDigits.has(digits))) fields.digits++
    const holder = norm(replaceNames(real.holderName ?? '', names))
    if (!holder || (norm(candidate.holder) && (norm(candidate.holder).includes(holder) || holder.includes(norm(candidate.holder))))) fields.holder++
  }

  // Totals: truth's printed values (opening balances are not kept by the parsers, so closing and flows only).
  const controls = truth.statements.flatMap((statement) => statement.controls)
  const printed = statements.flatMap((statement) => statement.balances)
  let totalsFound = 0
  for (const control of controls) {
    const values = printed
      .filter((balance) => balance.currency === control.currency)
      .flatMap((balance) => [balance.opening_balance, balance.closing_balance, balance.total_out, balance.total_in])
    if (values.some((value) => value !== null && cents(value) === cents(control.expected))) totalsFound++
  }

  const selfCheck = statements.length > 0 && statements.every((statement) => checkStatement(statement))
  const recall = truthRows.length ? matchedPairs.length / truthRows.length : outRows.length ? 0 : 1
  const precision = outRows.length ? matchedPairs.length / outRows.length : truthRows.length ? 0 : 1
  return {
    truthRows: truthRows.length,
    outRows: outRows.length,
    matched: matchedPairs.length,
    recall,
    precision,
    dateErrors,
    signErrors,
    unmatchedOut,
    kindExact: matchedPairs.filter(([out, real]) => out.kind === real.kind).length,
    kindCoarse: matchedPairs.filter(([out, real]) => COARSE[out.kind] === COARSE[real.kind]).length,
    descriptionExact: matchedPairs.filter(([out, real]) => norm(out.description) === norm(replaceNames(real.description, names))).length,
    counterpartyRight,
    counterpartyTotal,
    fields,
    totalsFound,
    totalsTotal: controls.length,
    selfCheck,
    reconciled: selfCheck && totalsFound === controls.length,
    statementsOut: statements.length,
    statementsTruth: truth.statements.length,
  }
}

/**
 * The client-side check the product can run on any answer: for each balance entry, the rows of that
 * account and currency add up to the printed flows, and opening ± flows gives the closing balance.
 * A statement passes when every balance entry with printed numbers passes and at least one number was checked.
 */
export function checkStatement(statement: OutStatement): boolean {
  let checked = 0
  for (const balance of statement.balances) {
    const digits = (balance.account_last_digits ?? '').replace(/\D/g, '').slice(-4)
    const rows = statement.rows.filter(
      (row) => row.currency === balance.currency && (statement.balances.length === 1 || !digits || (row.account_last_digits ?? '').replace(/\D/g, '').slice(-4) === digits),
    )
    const out = rows.filter((row) => row.direction === 'out').reduce((sum, row) => sum + cents(row.amount), 0)
    const into = rows.filter((row) => row.direction === 'in').reduce((sum, row) => sum + cents(row.amount), 0)
    if (balance.total_out !== null) {
      checked++
      if (cents(balance.total_out) !== out) return false
    }
    if (balance.total_in !== null) {
      checked++
      if (cents(balance.total_in) !== into) return false
    }
    if (balance.opening_balance !== null && balance.closing_balance !== null) {
      checked++
      const opening = Math.round(balance.opening_balance * 100)
      const closing = Math.round(balance.closing_balance * 100)
      const expected = statement.statement_kind === 'credit-card' ? opening + out - into : opening + into - out
      if (expected !== closing) return false
    }
  }
  return checked > 0
}
