/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { BankId, ParsedStatement } from '../domain/types'
import { failedControls, mergeStatements, parseStatementFile, SUPPORTED_BANKS } from './index'

// Local only: `demo-data/` holds real statements and is git-ignored. Output is counts only.
const ROOT = join(import.meta.dirname, '../../demo-data')
/** `demo-data/<folder>` → the bank it holds; BAC's predate the per-bank folders. */
const FOLDERS: Record<string, BankId> = { cc: 'bac', bank: 'bac', bcr: 'bcr', promerica: 'promerica', davibank: 'davibank', davivienda: 'davivienda', bn: 'bn', credisiman: 'credisiman' }

const banks = SUPPORTED_BANKS.map((bank) => ({
  bank,
  paths: Object.entries(FOLDERS)
    .filter(([folder, owner]) => owner === bank && existsSync(join(ROOT, folder)))
    .flatMap(([folder]) =>
      readdirSync(join(ROOT, folder))
        .filter((name) => name.toLowerCase().endsWith('.pdf'))
        .sort()
        .map((name) => join(ROOT, folder, name)),
    ),
})).filter(({ paths }) => paths.length > 0)

function countKinds(statements: { transactions: { kind: string }[] }[]): string {
  const counts = new Map<string, number>()
  for (const row of statements.flatMap((statement) => statement.transactions)) counts.set(row.kind, (counts.get(row.kind) ?? 0) + 1)
  return [...counts].map(([kind, count]) => `${kind} ${count}`).join(', ') || 'none'
}

describe.skipIf(banks.length === 0)('real statements in demo-data/', () => {
  test.each(banks)('$bank: every file parses and every statement reconciles', async ({ bank, paths }) => {
    const all: ParsedStatement[] = []
    for (const path of paths) {
      const name = path.slice(ROOT.length + 1)
      const statements = await parseStatementFile(new File([readFileSync(path)], name))
      for (const statement of statements) {
        expect(statement.bank, name).toBe(bank)
        expect(failedControls(statement), name).toEqual([])
      }
      expect(statements.flatMap((statement) => statement.controls).length, name).toBeGreaterThan(0)
      all.push(...statements)
    }
    const merged = mergeStatements(all)
    const controls = all.flatMap((statement) => statement.controls)
    const failed = all.flatMap(failedControls)
    console.log(
      `${bank}: ${paths.length} files, ${all.length} statements, ${merged.statements.length} after merging duplicates, ${merged.accounts.length} accounts; movements ${merged.transactions.length} (${countKinds([merged])}); controls ${controls.length - failed.length} passed, ${failed.length} failed`,
    )
  }, 120_000)
})
