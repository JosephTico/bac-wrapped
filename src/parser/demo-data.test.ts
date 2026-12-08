/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseStatement } from './index'

// Local only: `demo-data/` holds the owner's real statements and is git-ignored.
const ROOT = join(import.meta.dirname, '../../demo-data')
const files = ['cc', 'bank'].flatMap((kind) => {
  const dir = join(ROOT, kind)
  return existsSync(dir)
    ? readdirSync(dir).filter((name) => name.toLowerCase().endsWith('.pdf')).sort().map((name) => join(dir, name))
    : []
})

describe.skipIf(files.length === 0)('real statements in demo-data/', () => {
  test.each(files)('%s reconciles every control total', async (path) => {
    const name = path.slice(ROOT.length + 1)
    const statement = await parseStatement(new File([readFileSync(path)], name))
    const ok = statement.controls.filter((control) => control.expected === control.actual)
    console.log(
      `${name}: ${statement.accounts.length} accounts, ${statement.transactions.length} transactions, controls ${ok.length}/${statement.controls.length}`,
    )
    expect(statement.controls.length).toBeGreaterThan(0)
    expect(statement.controls.filter((control) => control.expected !== control.actual)).toEqual([])
  }, 30_000)
})
