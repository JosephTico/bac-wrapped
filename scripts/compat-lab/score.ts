// Re-scores every saved run under artifacts/tmp/compat-lab/runs/ and prints Markdown tables of counts and scores only.
// Usage: bun scripts/compat-lab/score.ts [label-filter-regex] [--docs id,id] [--per-doc]
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { buildNameMap, OUT, readTruth, score } from './lab.ts'
import type { OutStatement, Score } from './lab.ts'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { docs: { type: 'string' }, 'per-doc': { type: 'boolean', default: false } } })
const filter = new RegExp(positionals[0] ?? '.')
const onlyDocs = values.docs?.split(',')

interface Saved {
  summary: { route: string; id: string; cost: number; seconds: number; error: string | null; finish: string; failedCalls: number; calls: number; badRows: number; completionTokens: number; promptTokens: number }
  statements: OutStatement[] | undefined
}

interface Row {
  id: string
  summary: Saved['summary']
  score: Score
}

const groups = new Map<string, Row[]>()
for (const label of readdirSync(join(OUT, 'runs')).sort()) {
  if (!filter.test(label)) continue
  for (const file of readdirSync(join(OUT, 'runs', label))) {
    const id = file.replace(/\.json$/, '')
    if (onlyDocs && !onlyDocs.includes(id)) continue
    const saved = JSON.parse(readFileSync(join(OUT, 'runs', label, file), 'utf8')) as Saved
    const truth = readTruth(id)
    // PDF and image routes send the real document, so their names are scored unreplaced.
    const textRoute = !/^(pdf|img):/.test(saved.summary.route)
    const names = textRoute ? buildNameMap(truth.statements) : { words: new Map<string, string>() }
    const row = { id, summary: saved.summary, score: score(truth, saved.statements ?? [], names) }
    groups.set(label, [...(groups.get(label) ?? []), row])
  }
}

const pct = (part: number, whole: number) => (whole ? `${((100 * part) / whole).toFixed(1)}%` : 'n/a')
const sum = (rows: Row[], pick: (row: Row) => number) => rows.reduce((total, row) => total + pick(row), 0)

console.log('| configuration | docs | recall | precision | reconciled | client check passes (false passes) | kind (coarse) | kind (exact) | statement fields | printed totals read | counterparty | $/statement | s/statement (max) | failures |')
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for (const [label, rows] of groups) {
  const truthRows = sum(rows, (row) => row.score.truthRows)
  const outRows = sum(rows, (row) => row.score.outRows)
  const matched = sum(rows, (row) => row.score.matched)
  const perfect = (row: Row) => row.score.matched === row.score.truthRows && row.score.outRows === row.score.truthRows
  const fieldsRight = sum(rows, (row) => row.score.fields.bank + row.score.fields.kind + row.score.fields.periodEnd + row.score.fields.digits + row.score.fields.holder)
  const fieldsTotal = sum(rows, (row) => row.score.fields.count * 5)
  const failures = [
    ['call errors', sum(rows, (row) => row.summary.failedCalls)],
    ['truncated', rows.filter((row) => row.summary.finish.includes('length')).length],
    ['wrong date', sum(rows, (row) => row.score.dateErrors)],
    ['wrong sign', sum(rows, (row) => row.score.signErrors)],
    ['unmatched rows out', sum(rows, (row) => row.score.unmatchedOut)],
    ['malformed compact rows', sum(rows, (row) => row.summary.badRows)],
    ['statements missing', sum(rows, (row) => Math.max(0, row.score.statementsTruth - row.score.statementsOut))],
  ]
    .filter(([, count]) => Number(count) > 0)
    .map(([name, count]) => `${name} ${count}`)
    .join(', ')
  const seconds = rows.map((row) => row.summary.seconds)
  console.log(
    `| ${label} | ${rows.length} | ${pct(matched, truthRows)} | ${pct(matched, outRows)} | ${rows.filter((row) => row.score.reconciled).length}/${rows.length} | ` +
      `${rows.filter((row) => row.score.selfCheck).length} (${rows.filter((row) => row.score.selfCheck && !perfect(row)).length}) | ` +
      `${pct(sum(rows, (row) => row.score.kindCoarse), matched)} | ${pct(sum(rows, (row) => row.score.kindExact), matched)} | ${pct(fieldsRight, fieldsTotal)} | ` +
      `${pct(sum(rows, (row) => row.score.totalsFound), sum(rows, (row) => row.score.totalsTotal))} | ${pct(sum(rows, (row) => row.score.counterpartyRight), sum(rows, (row) => row.score.counterpartyTotal))} | ` +
      `${(sum(rows, (row) => row.summary.cost) / rows.length).toFixed(4)} | ${(sum(rows, (row) => row.summary.seconds) / rows.length).toFixed(1)} (${Math.max(...seconds).toFixed(0)}) | ${failures || 'none'} |`,
  )
}

if (values['per-doc']) {
  console.log('\n| configuration | statement | truth rows | out rows | matched | reconciled | client check | wrong date | wrong sign | unmatched out | $ | s | finish / error |')
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|')
  for (const [label, rows] of groups) {
    for (const row of rows.sort((a, b) => a.id.localeCompare(b.id))) {
      const { score: s, summary } = row
      console.log(
        `| ${label} | ${row.id} | ${s.truthRows} | ${s.outRows} | ${s.matched} | ${s.reconciled} | ${s.selfCheck} | ${s.dateErrors} | ${s.signErrors} | ${s.unmatchedOut} | ${summary.cost.toFixed(4)} | ${summary.seconds} | ${summary.finish} ${summary.error ? summary.error.slice(0, 80) : ''} |`,
      )
    }
  }
}
