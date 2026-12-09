// Scores round two's saved readings (artifacts/tmp/compat-lab/r2/) against the parsers and composes model pairs
// and agreement offline from first readings. No paid calls. Prints counts and scores only.
//   LAB_SCORE=1 [LAB_TABLES=runs,banks,pairs] [LAB_SAMPLE=id,id] \
//     pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts scripts/compat-lab/score2.lab.ts
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'vitest'
import type { ParsedStatement, Transaction } from '../../src/domain/types.ts'
import { buildNameMap, OUT, replaceNames } from './lab.ts'
import type { NameMap } from './lab.ts'

const R2 = join(OUT, 'r2')
const OTHERS = ['bcr', 'bn', 'promerica']
const BANK_OF: Record<string, string> = { cc: 'BAC card', bank: 'BAC account', bcr: 'BCR', bn: 'Banco Nacional', promerica: 'Promerica', davibank: 'Davibank', davivienda: 'Davivienda' }
export const SAMPLE = ['cc-03', 'cc-12', 'bank-02', 'bank-05', 'bcr-01', 'bn-01', 'promerica-01', 'davibank-01', 'davibank-02', 'davivienda-06', 'davivienda-11', 'davivienda-16']

interface Call {
  model: string
  cost: number
}
interface Reading {
  reading: 'first' | 'second'
  extraction: unknown
  error: string | null
  ms: number
}
interface Saved {
  id: string
  folder: string
  pair: string[]
  seconds: number
  cost: number
  calls: Call[]
  readings: Reading[]
  final: ParsedStatement[] | null
  error: string | null
  truth: ParsedStatement[]
}

/** One way of reading a file, ready to score: what it returned and what it took. */
interface Outcome {
  id: string
  folder: string
  final: ParsedStatement[]
  cost: number
  seconds: number
  secondFired: boolean
  /** Scored first reading, when a second one fired. */
  first?: ParsedStatement[]
  /** The first reading had no rows for a file that has movements. */
  firstEmpty: boolean
  error: string | null
}

interface Modules {
  mapExtraction(extraction: unknown, fileName: string): ParsedStatement[]
  failedControls(statement: ParsedStatement): unknown[]
}

const cents = (amount: number) => Math.round(Math.abs(amount) * 100)
const key = (row: Transaction) => `${row.date}|${cents(row.amount)}|${row.currency}|${row.direction}`
const norm = (text: string | undefined) => (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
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

interface Score {
  truthRows: number
  readRows: number
  matched: number
  kindExact: number
  kindCoarse: number
  partyTotal: number
  partyRight: number
  memoTotal: number
  memoRight: number
  fileRight: boolean
  /** The answer has no rows where the statement has some. */
  empty: boolean
  passed: boolean
}

function match(truthRows: Transaction[], readRows: Transaction[], names: NameMap): [Transaction, Transaction][] {
  const pool = new Map<string, Transaction[]>()
  for (const row of truthRows) pool.set(key(row), [...(pool.get(key(row)) ?? []), row])
  const pairs: [Transaction, Transaction][] = []
  for (const row of readRows) {
    const candidates = pool.get(key(row))
    if (!candidates?.length) continue
    const index = Math.max(0, candidates.findIndex((candidate) => norm(replaceNames(candidate.description, names)) === norm(row.description)))
    pairs.push([candidates.splice(index, 1)[0], row])
  }
  return pairs
}

function score(truth: ParsedStatement[], read: ParsedStatement[], folder: string, modules: Modules): Score {
  const names: NameMap = OTHERS.includes(folder) ? buildNameMap(truth) : { words: new Map() }
  const truthRows = truth.flatMap((statement) => statement.transactions)
  const readRows = read.flatMap((statement) => statement.transactions)
  const pairs = match(truthRows, readRows, names)
  const parties = pairs.filter(([real]) => real.counterparty)
  const memos = pairs.filter(([real]) => real.detail)
  return {
    truthRows: truthRows.length,
    readRows: readRows.length,
    matched: pairs.length,
    kindExact: pairs.filter(([real, got]) => real.kind === got.kind).length,
    kindCoarse: pairs.filter(([real, got]) => COARSE[real.kind] === COARSE[got.kind]).length,
    partyTotal: parties.length,
    partyRight: parties.filter(([real, got]) => {
      const want = norm(replaceNames(real.counterparty?.name ?? '', names))
      const have = norm(got.counterparty?.name)
      return have !== '' && (have === want || have.startsWith(want) || want.startsWith(have))
    }).length,
    memoTotal: memos.length,
    memoRight: memos.filter(([real, got]) => norm(replaceNames(real.detail ?? '', names)) === norm(got.detail)).length,
    fileRight: pairs.length === truthRows.length && readRows.length === truthRows.length,
    empty: truthRows.length > 0 && readRows.length === 0,
    passed: read.length > 0 && read.every((statement) => modules.failedControls(statement).length === 0),
  }
}

function load(run: string): Map<string, Saved> {
  const dir = join(R2, run)
  const saved = new Map<string, Saved>()
  if (!existsSync(dir)) return saved
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    const record = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Saved
    saved.set(record.id, record)
  }
  return saved
}

/**
 * A saved run as it happened; with `LAB_REMAP=1`, its readings go through today's mapper and checks again and the
 * device's rule picks between them (the second only when it fails fewer checks), with no new calls.
 */
function asRun(saved: Map<string, Saved>, modules: Modules): Outcome[] {
  const failuresOf = (statements: ParsedStatement[]) =>
    statements.length === 0 ? Number.POSITIVE_INFINITY : statements.reduce((sum, statement) => sum + modules.failedControls(statement).length, 0)
  return [...saved.values()].map((record) => {
    const second = record.readings.some((reading) => reading.reading === 'second')
    const mapped = (which: 'first' | 'second') => {
      const extraction = record.readings.find((reading) => reading.reading === which)?.extraction
      return extraction ? modules.mapExtraction(extraction, 'statement.pdf') : []
    }
    const firstStatements = mapped('first')
    const secondStatements = second ? mapped('second') : []
    const remapped =
      second && secondStatements.length > 0 && (firstStatements.length === 0 || failuresOf(secondStatements) < failuresOf(firstStatements)) ? secondStatements : firstStatements
    const truthRows = record.truth.reduce((sum, statement) => sum + statement.transactions.length, 0)
    return {
      id: record.id,
      folder: record.folder,
      final: process.env.LAB_REMAP === '1' ? remapped : (record.final ?? []),
      cost: record.cost,
      seconds: record.seconds,
      secondFired: second,
      first: second ? firstStatements : undefined,
      firstEmpty: truthRows > 0 && firstStatements.every((statement) => statement.transactions.length === 0),
      error: record.error,
    }
  })
}

/** A model's first reading of a file, from whichever saved run holds one. */
interface FirstReading {
  statements: ParsedStatement[]
  cost: number
  seconds: number
  failures: number
}

function firstReadings(runs: Map<string, Saved>[], model: string, modules: Modules): Map<string, FirstReading> {
  const readings = new Map<string, FirstReading>()
  for (const saved of runs) {
    for (const record of saved.values()) {
      if (readings.has(record.id) || record.pair[0] !== model) continue
      const reading = record.readings.find((candidate) => candidate.reading === 'first')
      if (!reading?.extraction) continue
      const statements = modules.mapExtraction(reading.extraction, 'statement.pdf')
      readings.set(record.id, {
        statements,
        cost: record.calls.filter((call) => call.model === model).reduce((sum, call) => sum + call.cost, 0),
        seconds: reading.ms / 1000,
        failures: statements.length === 0 ? Number.POSITIVE_INFINITY : statements.reduce((sum, statement) => sum + modules.failedControls(statement).length, 0),
      })
    }
  }
  return readings
}

/** `readWithAi`'s rule on two saved first readings: B only when A fails a check, kept when it fails fewer. */
function composePair(a: Map<string, FirstReading>, b: Map<string, FirstReading>, ids: string[], folderOf: (id: string) => string): Outcome[] {
  return ids.flatMap((id) => {
    const first = a.get(id)
    const second = b.get(id)
    if (!first || !second) return []
    const fired = first.failures > 0
    const final = fired && second.statements.length > 0 && (first.statements.length === 0 || second.failures < first.failures) ? second.statements : first.statements
    return [
      {
        id,
        folder: folderOf(id),
        final,
        cost: first.cost + (fired ? second.cost : 0),
        seconds: first.seconds + (fired ? second.seconds : 0),
        secondFired: fired,
        first: fired ? first.statements : undefined,
        firstEmpty: false,
        error: null,
      },
    ]
  })
}

/**
 * Two readings in parallel: a reading that passes every check wins (fewer failures, then A); when both fail,
 * A's statements keep only the rows B also read.
 */
function composeAgreement(a: Map<string, FirstReading>, b: Map<string, FirstReading>, ids: string[], folderOf: (id: string) => string): Outcome[] {
  return ids.flatMap((id) => {
    const x = a.get(id)
    const y = b.get(id)
    if (!x || !y) return []
    let final: ParsedStatement[]
    if (x.failures === 0 || y.failures === 0) final = y.failures < x.failures ? y.statements : x.statements
    else {
      const pool = new Map<string, number>()
      for (const row of y.statements.flatMap((statement) => statement.transactions)) pool.set(key(row), (pool.get(key(row)) ?? 0) + 1)
      final = x.statements.map((statement) => ({
        ...statement,
        transactions: statement.transactions.filter((row) => {
          const left = pool.get(key(row)) ?? 0
          if (left === 0) return false
          pool.set(key(row), left - 1)
          return true
        }),
      }))
    }
    return [{ id, folder: folderOf(id), final, cost: x.cost + y.cost, seconds: Math.max(x.seconds, y.seconds), secondFired: false, firstEmpty: false, error: null }]
  })
}

interface Summary {
  files: number
  truthRows: number
  readRows: number
  matched: number
  filesRight: number
  kindExact: number
  kindCoarse: number
  partyTotal: number
  partyRight: number
  memoTotal: number
  memoRight: number
  secondFired: number
  secondHelped: number
  secondHurt: number
  rightPassed: number
  right: number
  wrongCaught: number
  wrong: number
  cost: number
  seconds: number
  maxSeconds: number
  errors: number
  empty: number
  firstEmpty: number
  /** Rows of the files whose answer was not empty: what the reading does when it reads at all. */
  truthRead: number
  matchedRead: number
  readRowsRead: number
  bn: string
  bcr: string
}

function summarize(outcomes: Outcome[], truthOf: (id: string) => ParsedStatement[], modules: Modules): Summary {
  const sum: Summary = {
    files: 0, truthRows: 0, readRows: 0, matched: 0, filesRight: 0, kindExact: 0, kindCoarse: 0,
    partyTotal: 0, partyRight: 0, memoTotal: 0, memoRight: 0, secondFired: 0, secondHelped: 0, secondHurt: 0, rightPassed: 0, right: 0,
    wrongCaught: 0, wrong: 0, cost: 0, seconds: 0, maxSeconds: 0, errors: 0, empty: 0, firstEmpty: 0, truthRead: 0, matchedRead: 0, readRowsRead: 0, bn: '', bcr: '',
  }
  for (const outcome of outcomes) {
    const truth = truthOf(outcome.id)
    const s = score(truth, outcome.final, outcome.folder, modules)
    sum.files++
    sum.truthRows += s.truthRows
    sum.readRows += s.readRows
    sum.matched += s.matched
    sum.filesRight += s.fileRight ? 1 : 0
    if (s.empty) sum.empty++
    else {
      sum.truthRead += s.truthRows
      sum.matchedRead += s.matched
      sum.readRowsRead += s.readRows
    }
    if (outcome.id === 'bn-01') sum.bn = `${s.matched}/${s.truthRows}`
    if (outcome.id === 'bcr-01') sum.bcr = `${s.matched}/${s.truthRows}`
    sum.kindExact += s.kindExact
    sum.kindCoarse += s.kindCoarse
    sum.partyTotal += s.partyTotal
    sum.partyRight += s.partyRight
    sum.memoTotal += s.memoTotal
    sum.memoRight += s.memoRight
    if (s.fileRight) {
      sum.right++
      if (s.passed) sum.rightPassed++
    } else {
      sum.wrong++
      if (!s.passed) sum.wrongCaught++
    }
    if (outcome.secondFired) {
      sum.secondFired++
      if (outcome.first) {
        const before = score(truth, outcome.first, outcome.folder, modules)
        const gain = s.matched - (s.readRows - s.matched) - (before.matched - (before.readRows - before.matched))
        if (gain > 0) sum.secondHelped++
        if (gain < 0) sum.secondHurt++
      }
    }
    sum.cost += outcome.cost
    sum.seconds += outcome.seconds
    sum.maxSeconds = Math.max(sum.maxSeconds, outcome.seconds)
    sum.errors += outcome.error ? 1 : 0
    sum.firstEmpty += outcome.firstEmpty ? 1 : 0
  }
  return sum
}

const pct = (part: number, whole: number) => (whole ? `${((100 * part) / whole).toFixed(1)}%` : 'n/a')

function row(label: string, s: Summary): string {
  return [
    label,
    s.files,
    pct(s.matched, s.truthRows),
    pct(s.matched, s.readRows),
    `${s.readRows - s.matched}`,
    `${s.filesRight}/${s.files}`,
    s.empty,
    `${pct(s.matchedRead, s.truthRead)} / ${pct(s.matchedRead, s.readRowsRead)}`,
    s.bn || '–',
    s.bcr || '–',
    pct(s.kindCoarse, s.matched),
    pct(s.kindExact, s.matched),
    pct(s.partyRight, s.partyTotal),
    pct(s.memoRight, s.memoTotal),
    `${s.secondFired} (${s.secondHelped}+/${s.secondHurt}−)`,
    `${s.rightPassed}/${s.right}`,
    `${s.wrongCaught}/${s.wrong}`,
    (s.cost / Math.max(1, s.files)).toFixed(4),
    `${(s.seconds / Math.max(1, s.files)).toFixed(1)} (${s.maxSeconds.toFixed(0)})`,
    s.errors,
  ].join(' | ')
}

const HEADER =
  '| configuration | files | recall | precision | extra rows | files fully right | empty answers | recall / precision without empty answers | BN rows | BCR rows | kind coarse | kind exact | counterparty | memo | second reading fired (helped/hurt) | right readings passed | wrong readings caught | $/file | s/file (max) | errors |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'

async function loadModules(): Promise<Modules> {
  const [map, parser] = (await Promise.all(['../../src/parser/compat/map.ts', '../../src/parser/index.ts'].map((specifier) => import(specifier)))) as [
    Pick<Modules, 'mapExtraction'>,
    Pick<Modules, 'failedControls'>,
  ]
  return { mapExtraction: map.mapExtraction, failedControls: parser.failedControls }
}

test.skipIf(process.env.LAB_SCORE !== '1' || !existsSync(R2))('round two: scores', async () => {
  const modules = await loadModules()
  const runs = new Map(readdirSync(R2).map((name) => [name, load(name)] as const))
  const truthOf = (id: string) => [...runs.values()].find((saved) => saved.has(id))?.get(id)?.truth ?? []
  const folderOf = (id: string) => id.replace(/-\d+$/, '')
  const sample = process.env.LAB_SAMPLE?.split(',') ?? SAMPLE
  const out: string[] = []

  // 1. The production pathway (and every other full pipeline run) on every file, per bank.
  for (const [name, saved] of [...runs].filter(([name]) => name === 'baseline' || name.startsWith('pipeline-'))) {
    const outcomes = asRun(saved, modules)
    out.push(`## ${name} against the parsers, per bank\n`, HEADER)
    for (const folder of Object.keys(BANK_OF)) {
      const bank = outcomes.filter((outcome) => outcome.folder === folder)
      if (bank.length) out.push(`| ${row(BANK_OF[folder], summarize(bank, truthOf, modules))} |`)
    }
    out.push(`| ${row('**all banks**', summarize(outcomes, truthOf, modules))} |\n`)
  }

  // 1b. Two real runs side by side on the files both hold (`LAB_COMPARE=<run>,<run>`), per bank.
  const compare = process.env.LAB_COMPARE?.split(',') ?? []
  if (compare.length === 2) {
    const [before, after] = compare.map((name) => asRun(runs.get(name) ?? new Map(), modules))
    const ids = new Set(after.map((outcome) => outcome.id).filter((id) => before.some((outcome) => outcome.id === id)))
    out.push(
      `## ${compare[0]} → ${compare[1]}, same ${ids.size} files, per bank\n`,
      '| bank | files | rows right | precision | extra rows | files identical to the parser | second readings | empty first readings | $/file | s/file (max) |\n|---|---|---|---|---|---|---|---|---|---|',
    )
    const cell = (s: Summary) =>
      [pct(s.matched, s.truthRows), pct(s.matched, s.readRows), s.readRows - s.matched, `${s.filesRight}/${s.files}`, s.secondFired, s.firstEmpty, (s.cost / Math.max(1, s.files)).toFixed(4), `${(s.seconds / Math.max(1, s.files)).toFixed(1)} (${s.maxSeconds.toFixed(0)})`]
    const both = (folders: string[], label: string) => {
      const [x, y] = [before, after].map((outcomes) => summarize(outcomes.filter((outcome) => ids.has(outcome.id) && folders.includes(outcome.folder)), truthOf, modules))
      if (x.files === 0) return
      out.push(`| ${label} | ${x.files} | ${cell(x).map((value, index) => `${value} → ${cell(y)[index]}`).join(' | ')} |`)
    }
    for (const folder of Object.keys(BANK_OF)) both([folder], BANK_OF[folder])
    both(Object.keys(BANK_OF), '**all**')
    out.push('')
  }

  // 2. Every saved run, on the sample and on every file it has.
  out.push('\n## Saved runs, on the screening sample\n', HEADER)
  for (const [name, saved] of [...runs].sort()) {
    const outcomes = asRun(saved, modules).filter((outcome) => sample.includes(outcome.id))
    if (outcomes.length) out.push(`| ${row(name, summarize(outcomes, truthOf, modules))} |`)
  }
  out.push('\n## Saved runs, on every file each holds\n', HEADER)
  for (const [name, saved] of [...runs].sort()) {
    const outcomes = asRun(saved, modules)
    if (outcomes.length > sample.length) out.push(`| ${row(name, summarize(outcomes, truthOf, modules))} |`)
  }

  // 3. Pairs and agreement, composed from first readings.
  const sources = [...runs.values()]
  const models = ['deepseek/deepseek-v4.1-flash', 'z-ai/glm-5.3-flash', 'openai/gpt-6-luna', 'google/gemini-3.1-flash-lite']
  const firsts = new Map(models.map((model) => [model, firstReadings(sources.filter((saved) => [...saved.values()][0]?.pair[0] === model && !/^(text|prompt|rep)-/.test(runName(runs, saved))), model, modules)] as const))
  const short = (model: string) => model.split('/')[1]
  for (const scope of ['sample', 'all'] as const) {
    out.push(`\n## Single models, pairs and agreement (${scope === 'sample' ? 'screening sample' : 'every file both readings exist for'})\n`, HEADER)
    for (const a of models) {
      const ids = [...(firsts.get(a)?.keys() ?? [])].filter((id) => scope === 'all' || sample.includes(id))
      const alone = ids.flatMap((id) => {
        const reading = firsts.get(a)?.get(id)
        return reading ? [{ id, folder: folderOf(id), final: reading.statements, cost: reading.cost, seconds: reading.seconds, secondFired: false, firstEmpty: false, error: null }] : []
      })
      if (alone.length) out.push(`| ${row(`${short(a)} alone`, summarize(alone, truthOf, modules))} |`)
      for (const b of models) {
        if (a === b) continue
        const both = ids.filter((id) => firsts.get(b)?.has(id))
        if (both.length < (scope === 'sample' ? sample.length - 1 : sample.length + 1)) continue
        out.push(`| ${row(`${short(a)} → ${short(b)}`, summarize(composePair(firsts.get(a) ?? new Map(), firsts.get(b) ?? new Map(), both, folderOf), truthOf, modules))} |`)
        if (models.indexOf(a) < models.indexOf(b)) {
          out.push(`| ${row(`${short(a)} + ${short(b)} agreement`, summarize(composeAgreement(firsts.get(a) ?? new Map(), firsts.get(b) ?? new Map(), both, folderOf), truthOf, modules))} |`)
        }
      }
    }
  }
  writeFileSync(join(OUT, 'r2-scores.md'), `${out.join('\n')}\n`)
  process.stdout.write(`${out.join('\n')}\n`)
})

function runName(runs: Map<string, Map<string, Saved>>, saved: Map<string, Saved>): string {
  return [...runs].find(([, value]) => value === saved)?.[0] ?? ''
}
