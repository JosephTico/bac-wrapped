/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { Extraction } from '../../ai/extract-contract'
import type { AiReadStage, Transaction } from '../../domain/types'
import { failedControls, parseStatementFile } from '../index'
import { readWithAi } from './read'

// Local only and paid: one reading through the dev Worker (`worker-dev` on 8787), on the owner's own
// Davivienda statement, compared with the parser's result. Runs with `COMPAT_E2E=1`. Prints counts only.
const FILE = join(import.meta.dirname, '../../../demo-data/davivienda/2026-05-03-account.pdf')
const run = process.env.COMPAT_E2E === '1' && existsSync(FILE)

const devWorker = async (input: unknown, options: { reading?: string; signal?: AbortSignal } = {}): Promise<Extraction> => {
  const response = await fetch('http://127.0.0.1:8787/api/extract', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' },
    body: JSON.stringify({ ...(input as object), reading: options.reading ?? 'first' }),
    signal: options.signal,
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return ((await response.json()) as { extraction: Extraction }).extraction
}

const key = (row: Transaction) => `${row.date}|${Math.round(row.amount * 100)}|${row.currency}|${row.direction}`

describe.skipIf(!run)('compatibility mode end to end', () => {
  test('a Davivienda statement read with AI against its parser', async () => {
    const file = new File([readFileSync(FILE)], 'davivienda.pdf')
    const parsed = await parseStatementFile(file)
    const stages: AiReadStage[] = []
    const started = performance.now()
    const read = await readWithAi(file, { extract: devWorker, onStage: (stage) => stages.push(stage) })
    const seconds = (performance.now() - started) / 1000

    const pool = new Map<string, number>()
    for (const row of parsed.flatMap((statement) => statement.transactions)) pool.set(key(row), (pool.get(key(row)) ?? 0) + 1)
    let matched = 0
    for (const row of read.flatMap((statement) => statement.transactions)) {
      const left = pool.get(key(row)) ?? 0
      if (left > 0) {
        matched++
        pool.set(key(row), left - 1)
      }
    }
    const controls = read.flatMap((statement) => statement.controls)
    const failed = read.flatMap(failedControls)
    console.log(
      `E2E statements parser ${parsed.length} / ai ${read.length} (banks ${[...new Set(read.map((statement) => statement.bank))].join(',')}); rows parser ${parsed.flatMap((s) => s.transactions).length} / ai ${read.flatMap((s) => s.transactions).length}, matched ${matched}; checks ${controls.length - failed.length}/${controls.length} passed; second reading ${stages.includes('second-reading')}; ${seconds.toFixed(1)} s`,
    )
    expect(read.length).toBeGreaterThan(0)
  }, 300_000)
})
