/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { ExtractedStatement } from '../../ai/extract-contract'
import { checkAnswer, failures } from "./checks"

// Local only: the compatibility-mode experiment's raw answers (git-ignored, real data). Prints counts only.
const RUNS = join(import.meta.dirname, '../../../artifacts/tmp/compat-lab/runs')
const runs = existsSync(RUNS) ? readdirSync(RUNS).filter((name) => /\.doc\.mask\.r\d\.p2$|^img-/.test(name)) : []

interface Saved {
  statements: ExtractedStatement[] | null
  summary: { matched: number; truthRows: number; outRows: number; statementsOut: number; statementsTruth: number }
}

describe.skipIf(runs.length === 0)('checks on the experiment answers', () => {
  test('right readings pass, wrong readings are caught', () => {
    const lines: string[] = []
    const failedBy = new Map<string, number>()
    for (const run of runs.sort()) {
      let right = 0
      let rightPassed = 0
      let wrong = 0
      let wrongCaught = 0
      for (const file of readdirSync(join(RUNS, run)).filter((name) => name.endsWith('.json'))) {
        const saved = JSON.parse(readFileSync(join(RUNS, run, file), 'utf8')) as Saved
        if (!saved.statements) continue
        const { matched, truthRows, outRows } = saved.summary
        const isRight = matched === truthRows && outRows === truthRows
        const checks = checkAnswer(saved.statements.filter((statement) => statement.statement_kind !== "other")).flat()
        const passed = failures(checks) === 0
        if (isRight) {
          right++
          if (passed) rightPassed++
          else for (const check of checks) if (check.expected !== check.actual) failedBy.set(`${file.replace(/-\d+\.json$/, '')} ${check.label}`, (failedBy.get(`${file.replace(/-\d+\.json$/, '')} ${check.label}`) ?? 0) + 1)
        } else {
          wrong++
          if (!passed) wrongCaught++
        }
      }
      lines.push(`${run}: right ${rightPassed}/${right} pass, wrong ${wrongCaught}/${wrong} caught`)
    }
    console.log(`CHECKS\n${lines.join('\n')}\nfailed on right readings: ${[...failedBy].map(([key, count]) => `${key} ${count}`).join(', ') || 'none'}`)
    expect(lines.length).toBeGreaterThan(0)
  })
})
