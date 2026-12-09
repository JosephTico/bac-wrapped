// Dumps the hand-written parsers' reading of every statement in demo-data/ (the experiment's ground truth)
// and the pdf.js text lines the device route starts from. Writes only under artifacts/tmp/compat-lab/
// and prints counts only. Skips when demo-data/ is absent.
// Run: pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'vitest'
import type { ParsedStatement } from '../../src/domain/types.ts'
import type { PdfLine } from './lab.ts'

const ROOT = join(import.meta.dirname, '../..')
const DEMO = join(ROOT, 'demo-data')
const OUT = join(ROOT, 'artifacts/tmp/compat-lab')

interface ParserModules {
  parseStatementFile(file: File): Promise<ParsedStatement[]>
  extractLines(data: ArrayBuffer): Promise<PdfLine[]>
}

/**
 * The parsers are written for Vite's resolver (extensionless imports, `?url` assets), which this script
 * folder's Node type-check does not follow; Vitest loads them at run time.
 */
async function loadParsers(): Promise<ParserModules> {
  const specifiers = ['../../src/parser/index.ts', '../../src/parser/extract.ts']
  const [index, extract] = (await Promise.all(specifiers.map((specifier) => import(specifier)))) as [ParserModules, ParserModules]
  return { parseStatementFile: index.parseStatementFile, extractLines: extract.extractLines }
}

test.skipIf(!existsSync(DEMO))('dump ground truth', async () => {
  const { parseStatementFile, extractLines } = await loadParsers()
  mkdirSync(join(OUT, 'truth'), { recursive: true })
  mkdirSync(join(OUT, 'lines'), { recursive: true })
  const index: Record<string, unknown>[] = []
  for (const folder of readdirSync(DEMO).sort()) {
    if (folder.startsWith('.')) continue
    const names = readdirSync(join(DEMO, folder)).filter((name) => name.toLowerCase().endsWith('.pdf')).sort()
    for (const [position, name] of names.entries()) {
      const id = `${folder}-${String(position + 1).padStart(2, '0')}`
      const bytes = readFileSync(join(DEMO, folder, name))
      const statements = await parseStatementFile(new File([bytes], name))
      const lines = await extractLines(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
      writeFileSync(join(OUT, 'truth', `${id}.json`), JSON.stringify({ id, path: `${folder}/${name}`, statements }, null, 1))
      writeFileSync(join(OUT, 'lines', `${id}.json`), JSON.stringify(lines))
      const rows = statements.flatMap((statement) => statement.transactions)
      index.push({
        id,
        path: `${folder}/${name}`,
        bank: statements[0]?.bank,
        kinds: [...new Set(statements.map((statement) => statement.kind))],
        statements: statements.length,
        accounts: statements.reduce((sum, statement) => sum + statement.accounts.length, 0),
        pages: Math.max(...lines.map((line) => line.page)),
        lines: lines.length,
        rows: rows.length,
        currencies: [...new Set(rows.map((row) => row.currency))],
        controls: statements.reduce((sum, statement) => sum + statement.controls.length, 0),
      })
    }
  }
  writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1))
  console.log(`compat-lab truth: ${index.length} files dumped`)
})
