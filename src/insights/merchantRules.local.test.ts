/// <reference types="node" />
/**
 * Local only: how much of the owner's real year the merchant rules classify
 * without the AI. Skipped wherever the git-ignored `demo-data/cc/` is absent.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mergeStatements, parseStatementFile } from '../parser'
import { groupMerchants, lookupMerchantRule } from './merchants'
import { DEFAULT_CRC_PER_USD } from './money'

const DIR = join(import.meta.dirname, '../../demo-data/cc')
const files = existsSync(DIR) ? readdirSync(DIR).filter((name) => name.toLowerCase().endsWith('.pdf')).sort() : []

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
