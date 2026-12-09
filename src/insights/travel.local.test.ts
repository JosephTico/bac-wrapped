/// <reference types="node" />
/**
 * Local only: builds the Wrapped from the owner's git-ignored statements and
 * writes the travel places to the git-ignored `artifacts/tmp/travel/places.txt`. Skipped wherever `demo-data/` is absent.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mergeStatements, parseStatementFile } from '../parser'
import { buildWrapped } from './wrapped'

const DIR = join(import.meta.dirname, '../../demo-data/cc')
const files = existsSync(DIR) ? readdirSync(DIR).filter((name) => name.toLowerCase().endsWith('.pdf')).sort() : []

describe.skipIf(files.length === 0)('travel on the real statements', () => {
  it('lists each place once, under a real city name', async () => {
    const statements = await Promise.all(files.map((name) => parseStatementFile(new File([readFileSync(join(DIR, name))], name))))
    const { travel } = buildWrapped(mergeStatements(statements.flat()))
    const places = travel?.places ?? []
    const out = join(import.meta.dirname, '../../artifacts/tmp/travel')
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, 'places.txt'), places.map((place) => `${place.city ?? '(sin ciudad)'}, ${place.country}: ${place.count} compras, desde ${place.first}`).join('\n'))

    const names = places.map((place) => `${place.country}|${place.city ?? ''}`)
    expect(new Set(names).size).toBe(names.length)
    // A stub of a longer name is never a city on its own.
    for (const place of places) expect(place.city ?? '').not.toMatch(/^(?:Ciudad|City|San|Santa|New)$/i)
    // A country appears either as its cities or alone, never both.
    for (const place of places.filter((other) => other.city === null)) {
      expect(places.filter((other) => other.country === place.country)).toHaveLength(1)
    }
  }, 120_000)
})
