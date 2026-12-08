/// <reference types="node" />
/**
 * Local only: runs the normaliser over the owner's git-ignored card extract
 * and prints the resulting keys. Skipped wherever `artifacts/` is absent.
 */

import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { normalizeMerchant } from './normalize'

const FILE = new URL('../../artifacts/tmp/statements/cc-rows.tsv', import.meta.url)

describe.skipIf(!existsSync(FILE))('normalizeMerchant on the local card extract', () => {
  it('collapses descriptor variants into one key per merchant', () => {
    const counts = new Map<string, number>()
    const variants = new Map<string, Set<string>>()
    for (const line of readFileSync(FILE, 'utf8').split('\n')) {
      const [, description = '', place = ''] = line.split('\t')
      // The extract sometimes shifts the descriptor into the place column.
      const [text, lugar] = description.trim() ? [description.trim(), place.trim()] : [place.trim(), '']
      if (!text || text.startsWith('PAGO ')) continue
      const key = normalizeMerchant(text, lugar || undefined)
      counts.set(key, (counts.get(key) ?? 0) + 1)
      if (!variants.has(key)) variants.set(key, new Set())
      variants.get(key)!.add(text)
    }
    const top = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 40)
    console.log(`distinct keys: ${counts.size}\n${top.map(([key, count]) => `${String(count).padStart(5)}  ${key}  (${variants.get(key)!.size} variants)`).join('\n')}`)

    for (const key of ['UBER', 'UBER EATS', 'DIDI', 'DIDI FOOD', 'MAS X MENOS', 'WALMART']) {
      expect(variants.get(key)?.size ?? 0).toBeGreaterThan(1)
    }
  })
})
