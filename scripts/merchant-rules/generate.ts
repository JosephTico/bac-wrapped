// Regenerates `src/insights/merchantRules.ts` from its current rules plus a git-ignored additions file
// produced by the merchant research (`artifacts/tmp/merchant-rules/additions.json`). The header comment of
// the rules file is kept as it is on disk; only the data array is rewritten, sorted by pattern.
//
//   mise exec -- node scripts/merchant-rules/generate.ts <additions.json> <out.ts> [removed.txt]
//
// Write to a scratch path first, test it, and only then copy it over the live file.
import { readFileSync, writeFileSync } from 'node:fs'

/** Same shape as `MerchantRule` in the rules file, which this script reads as text so it stays a plain Node script. */
interface MerchantRule {
  pattern: string
  match: 'exact' | 'prefix'
  key: string
  name: string
  category: string
  online: boolean
  country: string | null
  city: string | null
}

interface Spec {
  pattern: string
  match: 'exact' | 'prefix'
  /** Key of an existing merchant this pattern joins; its fields are copied. */
  joins?: string
  key?: string
  name?: string
  category?: MerchantRule['category']
  online?: boolean
  country?: string | null
  city?: string | null
}
interface Additions {
  chains: Spec[]
  singles: Spec[]
  /** Existing patterns to drop, with the reason. */
  remove: Record<string, string>
  /** Single places whose key belongs to an existing merchant. */
  joinSingles?: Record<string, string>
}

const [additionsPath, outPath, removedPath] = process.argv.slice(2)
if (!additionsPath || !outPath) throw new Error('usage: generate.ts <additions.json> <out.ts> [removed.txt]')

const RULES_FILE = new URL('../../src/insights/merchantRules.ts', import.meta.url)
const source = readFileSync(RULES_FILE, 'utf8')
const OPEN = 'export const MERCHANT_RULES: MerchantRule[] = [\n'
const head = source.slice(0, source.indexOf(OPEN) + OPEN.length)
// The data array is one object literal per line; evaluate it as such.
const body = source.slice(head.length, source.lastIndexOf(']'))
const MERCHANT_RULES = new Function(`return [${body}]`)() as MerchantRule[]
const additions = JSON.parse(readFileSync(additionsPath, 'utf8')) as Additions

const fieldsOf = (rule: MerchantRule) => ({ key: rule.key, name: rule.name, category: rule.category, online: rule.online, country: rule.country, city: rule.city })
const removedLines: string[] = []
const rules: MerchantRule[] = []
for (const rule of MERCHANT_RULES) {
  if (additions.remove[rule.pattern]) {
    const line = source.split('\n').find((text) => text.includes(`pattern: ${quote(rule.pattern)},`))
    removedLines.push(`${line?.trim() ?? rule.pattern}  # ${additions.remove[rule.pattern]}`)
    continue
  }
  rules.push(rule)
}
const byKey = new Map(MERCHANT_RULES.map((rule) => [rule.key, fieldsOf(rule)]))
const joinSingles = additions.joinSingles ?? {}

for (const spec of [...additions.chains, ...additions.singles]) {
  const joined = spec.joins ?? joinSingles[spec.key ?? '']
  if (joined) {
    const fields = byKey.get(joined)
    if (!fields) throw new Error(`${spec.pattern}: no existing merchant ${joined}`)
    rules.push({ pattern: spec.pattern, match: spec.match, ...fields })
    continue
  }
  const { key, name, category, online, country } = spec
  if (!key || !name || !category || online === undefined || country === undefined) throw new Error(`${spec.pattern}: incomplete rule`)
  const rule: MerchantRule = { pattern: spec.pattern, match: spec.match, key, name, category, online, country: online ? null : country, city: online || spec.match === 'prefix' ? null : (spec.city ?? null) }
  byKey.set(key, byKey.get(key) ?? fieldsOf(rule))
  rules.push(rule)
}

const seen = new Map<string, string>()
for (const rule of rules) {
  if (seen.has(rule.pattern)) throw new Error(`duplicate pattern ${rule.pattern}`)
  seen.set(rule.pattern, rule.key)
  const first = byKey.get(rule.key)!
  if (JSON.stringify(first) !== JSON.stringify(fieldsOf(rule))) throw new Error(`key ${rule.key} has rules that disagree`)
}
rules.sort((a, b) => (a.pattern < b.pattern ? -1 : a.pattern > b.pattern ? 1 : 0))

function quote(value: string | null): string {
  return value === null ? 'null' : `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}
const lines = rules.map(
  (r) =>
    `  { pattern: ${quote(r.pattern)}, match: '${r.match}', key: ${quote(r.key)}, name: ${quote(r.name)}, category: '${r.category}', online: ${r.online}, country: ${quote(r.country)}, city: ${quote(r.city)} },`,
)
writeFileSync(outPath, `${head}${lines.join('\n')}\n]\n`)
if (removedPath) writeFileSync(removedPath, removedLines.length ? `${removedLines.join('\n')}\n` : '')
console.log(`rules ${MERCHANT_RULES.length} → ${rules.length}; merchants ${new Set(MERCHANT_RULES.map((r) => r.key)).size} → ${new Set(rules.map((r) => r.key)).size}; removed ${removedLines.length}`)
