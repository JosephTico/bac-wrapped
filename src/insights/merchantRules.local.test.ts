/// <reference types="node" />
/**
 * Local only: how much of the owner's real purchases the merchant rules
 * classify without the AI. Skipped wherever the git-ignored statements in
 * `demo-data/cc/` (one year) and `demo-data/history/` (his card statements
 * since 2021, from his mailbox) are absent.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ParsedStatement } from '../domain/types'
import { mergeStatements, parseStatementFile } from '../parser'
import { groupMerchants, lookupMerchantRule } from './merchants'
import { DEFAULT_CRC_PER_USD } from './money'

const DIR = join(import.meta.dirname, '../../demo-data/cc')
const files = existsSync(DIR) ? readdirSync(DIR).filter((name) => name.toLowerCase().endsWith('.pdf')).sort() : []
/** The owner's own card statements of every year; `history/other` holds other people's and stays out. */
const HISTORY = ['bac', 'promerica'].map((bank) => join(import.meta.dirname, '../../demo-data/history', bank)).filter((dir) => existsSync(dir) && statSync(dir).isDirectory())
const historyFiles = HISTORY.flatMap((dir) => readdirSync(dir).filter((name) => /\.pdf$/i.test(name)).map((name) => join(dir, name)))

describe.skipIf(files.length === 0)('merchant rules on the real card statements', () => {
  // The rules leave out single places and chains abroad on purpose (they would say where their author travelled), so trips are not covered.
  it('classify at least 80 % of the purchases', async () => {
    const statements = (await Promise.all(files.map((name) => parseStatementFile(new File([readFileSync(join(DIR, name))], name))))).flat()
    const merchants = [...groupMerchants(mergeStatements(statements), DEFAULT_CRC_PER_USD).values()].filter((group) => group.purchases > 0)
    const covered = merchants.filter((group) => lookupMerchantRule(group.key))
    const purchases = merchants.reduce((sum, group) => sum + group.purchases, 0)
    const coveredPurchases = covered.reduce((sum, group) => sum + group.purchases, 0)
    const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)} %`
    console.log(
      `merchants covered: ${covered.length}/${merchants.length} (${percent(covered.length, merchants.length)}); ` +
        `purchases covered: ${coveredPurchases}/${purchases} (${percent(coveredPurchases, purchases)})`,
    )
    expect(coveredPurchases / purchases).toBeGreaterThanOrEqual(0.8)
  }, 60_000)
})

describe.skipIf(historyFiles.length === 0)('merchant rules on six years of card statements', () => {
  // Statements in layouts no parser reads (BAC before mid-2023, Promerica before 2024) are skipped.
  it('classify at least 80 % of the purchases overall', async () => {
    const statements: ParsedStatement[] = []
    for (const path of historyFiles) {
      try {
        statements.push(...(await parseStatementFile(new File([readFileSync(path)], path.split('/').pop()!))))
      } catch {
        // An older layout: counted by the research, not here.
      }
    }
    const byYear: Record<string, [number, number]> = {}
    for (const group of groupMerchants(mergeStatements(statements), DEFAULT_CRC_PER_USD).values()) {
      const covered = lookupMerchantRule(group.key) !== null
      for (const tx of group.rows) {
        if (tx.kind !== 'purchase') continue
        const year = (byYear[tx.date.slice(0, 4)] ??= [0, 0])
        year[0] += 1
        if (covered) year[1] += 1
      }
    }
    const total = Object.values(byYear).reduce((sum, [all]) => sum + all, 0)
    const covered = Object.values(byYear).reduce((sum, [, hit]) => sum + hit, 0)
    console.log(Object.entries(byYear).sort().map(([year, [all, hit]]) => `${year}: ${hit}/${all} (${((100 * hit) / all).toFixed(1)} %)`).join('; '), `| overall ${((100 * covered) / total).toFixed(1)} %`)
    expect(covered / total).toBeGreaterThanOrEqual(0.8)
  }, 300_000)
})
