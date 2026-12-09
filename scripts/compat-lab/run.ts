// Runs one configuration of the compatibility-mode experiment on some statements and scores it.
// Usage: bun scripts/compat-lab/run.ts --route layout --model google/gemini-3.1-flash-lite --docs bank-02,cc-03
//   [--shape verbose|compact] [--paging doc|page] [--nomask] [--rep 1] [--max-tokens 30000]
// Routes: layout | markdown | conv:<name> (reads artifacts/tmp/compat-lab/conv/<name>/<id>.md)
//   | pdf:<engine> (native, pdf-text, mistral-ocr, cloudflare-ai) | img:<variant> (artifacts/tmp/compat-lab/img/<variant>/<id>/)
// PDF and image routes cannot be masked and accept only the owner's own statements.
// Writes raw outputs under artifacts/tmp/compat-lab/runs/ and one summary line per statement to runs.jsonl.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import {
  buildNameMap,
  callOpenRouter,
  joinPages,
  layoutPages,
  markdownPages,
  maskIdentifiers,
  normalizeOutput,
  OUT,
  readLines,
  readTruth,
  replaceNames,
  ROOT,
  score,
  systemPrompt,
} from './lab.ts'
import type { CallResult, ContentPart, NameMap, OutBalance, OutStatement, Shape, Truth } from './lab.ts'

const OWNER_FOLDERS = ['cc/', 'bank/', 'davibank/', 'davivienda/']
/** Usage on the key when the experiment started, and the most the experiment may spend. */
const START_USAGE = 0.895214705
const BUDGET = 4

const { values } = parseArgs({
  options: {
    route: { type: 'string' },
    model: { type: 'string' },
    docs: { type: 'string' },
    shape: { type: 'string', default: 'verbose' },
    paging: { type: 'string', default: 'doc' },
    nomask: { type: 'boolean', default: false },
    rep: { type: 'string', default: '1' },
    'max-tokens': { type: 'string', default: '30000' },
  },
})
const route = values.route ?? 'layout'
const model = values.model ?? 'google/gemini-3.1-flash-lite'
const docs = (values.docs ?? '').split(',').filter(Boolean)
const shape = values.shape as Shape
const paging = values.paging as 'doc' | 'page'
const mask = !values.nomask
const rep = Number(values.rep)
const maxTokens = Number(values['max-tokens'])

const apiKey = /^OPENROUTER_API_KEY=(.*)$/m.exec(readFileSync(join(ROOT, '.dev.vars'), 'utf8'))?.[1]?.trim().replace(/^"|"$/g, '')
if (!apiKey) throw new Error('OPENROUTER_API_KEY missing from .dev.vars')

const keyInfo = (await (await fetch('https://openrouter.ai/api/v1/key', { headers: { authorization: `Bearer ${apiKey}` } })).json()) as { data: { usage: number } }
const spent = keyInfo.data.usage - START_USAGE
if (spent >= BUDGET - 0.05) throw new Error(`budget reached: $${spent.toFixed(3)} spent`)
console.log(`spent so far $${spent.toFixed(3)} of $${BUDGET}`)

const textRoute = !/^(pdf|img):/.test(route)
// `p2`: the prompt with the card interest-section, split-column and date-column rules added after the first pass.
const label = [route.replace(':', '-'), model.replace('/', '__'), shape, paging, textRoute ? (mask ? 'mask' : 'nomask') : 'raw', `r${rep}`, 'p2'].join('.')
const dir = join(OUT, 'runs', label)
mkdirSync(dir, { recursive: true })

interface Input {
  /** One user message per call: the whole document, or one page each. */
  messages: (string | ContentPart[])[]
}

function textInput(pages: string[], names: NameMap): { pages: string[]; masked: number } {
  let masked = 0
  const out = pages.map((page) => {
    const result = mask ? maskIdentifiers(page) : { text: page, replacements: 0 }
    masked += result.replacements
    return replaceNames(result.text, names)
  })
  return { pages: out, masked }
}

function pagedMessages(pages: string[]): string[] {
  if (paging === 'doc') return [`Statement file, ${pages.length} pages:\n\n${joinPages(pages)}`]
  const header = pages[0].split('\n').slice(0, 30).join('\n')
  return pages.map((page, index) =>
    index === 0
      ? `Page 1 of ${pages.length} of one statement file. Extract only what this page prints.\n\n${page}`
      : `Page ${index + 1} of ${pages.length} of one statement file. Extract only what this page prints. For context only (do not extract rows from it), page 1 begins:\n---\n${header}\n---\n\nPage ${index + 1}:\n${page}`,
  )
}

function buildInput(truth: Truth, names: NameMap): Input & { masked: number; chars: number } {
  const owner = OWNER_FOLDERS.some((folder) => truth.path.startsWith(folder))
  if (route === 'layout' || route === 'markdown' || route.startsWith('conv:')) {
    let pages: string[]
    if (route === 'layout') pages = layoutPages(readLines(truth.id))
    else if (route === 'markdown') pages = markdownPages(readLines(truth.id))
    else pages = [readFileSync(join(OUT, 'conv', route.slice(5), `${truth.id}.md`), 'utf8')]
    const { pages: ready, masked } = textInput(pages, names)
    const messages = route.startsWith('conv:') ? [`Statement file converted to Markdown:\n\n${ready[0]}`] : pagedMessages(ready)
    return { messages, masked, chars: messages.reduce((sum, message) => sum + message.length, 0) }
  }
  if (!owner) throw new Error(`${truth.id}: PDF and image routes take only the owner's own statements`)
  if (route.startsWith('pdf:')) {
    const data = readFileSync(join(ROOT, 'demo-data', truth.path)).toString('base64')
    return {
      messages: [[{ type: 'text', text: 'Statement file attached.' }, { type: 'file', file: { filename: 'statement.pdf', file_data: `data:application/pdf;base64,${data}` } }]],
      masked: 0,
      chars: 0,
    }
  }
  if (route.startsWith('img:')) {
    const folder = join(OUT, 'img', route.slice(4), truth.id)
    const files = readdirSync(folder).filter((name) => /\.(png|jpe?g)$/.test(name)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    const parts = files.map((name): ContentPart => ({
      type: 'image_url',
      image_url: { url: `data:image/${name.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(join(folder, name)).toString('base64')}` },
    }))
    if (paging === 'page') return { messages: parts.map((part, index) => [{ type: 'text', text: `Page ${index + 1} of ${parts.length} of one statement file. Extract only what this page prints.` }, part]), masked: 0, chars: 0 }
    return { messages: [[{ type: 'text', text: `Statement file, ${parts.length} page images in order.` }, ...parts]], masked: 0, chars: 0 }
  }
  throw new Error(`unknown route ${route}`)
}

function mergePages(outputs: OutStatement[][]): OutStatement[] {
  const merged: OutStatement[] = []
  for (const statements of outputs) {
    for (const statement of statements) {
      const target = merged.find((candidate) => candidate.statement_kind === statement.statement_kind && candidate.period_end === statement.period_end) ?? merged.at(-1)
      if (!target) {
        merged.push({ ...statement, balances: [...statement.balances], rows: [...statement.rows] })
        continue
      }
      target.rows.push(...statement.rows)
      for (const balance of statement.balances) mergeBalance(target.balances, balance)
    }
  }
  return merged
}

function mergeBalance(balances: OutBalance[], balance: OutBalance): void {
  const existing = balances.find((candidate) => candidate.currency === balance.currency && candidate.account_last_digits === balance.account_last_digits)
  if (!existing) {
    balances.push({ ...balance })
    return
  }
  existing.opening_balance ??= balance.opening_balance
  existing.closing_balance ??= balance.closing_balance
  existing.total_out ??= balance.total_out
  existing.total_in ??= balance.total_in
}

async function runDoc(id: string): Promise<void> {
  const truth = readTruth(id)
  // PDF and image routes send the real document: nothing is replaced, so nothing is scored as replaced.
  const names = textRoute ? buildNameMap(truth.statements) : { words: new Map<string, string>() }
  const input = buildInput(truth, names)
  const plugins = route.startsWith('pdf:') ? [{ id: 'file-parser', pdf: { engine: route.slice(4) } }] : undefined
  const started = performance.now()
  const calls: CallResult[] = await Promise.all(
    input.messages.map((user) => callOpenRouter(apiKey as string, { model, system: systemPrompt(shape), user, shape, maxTokens, plugins })),
  )
  const seconds = (performance.now() - started) / 1000
  let badRows = 0
  const outputs = calls.map((call) => {
    if (!call.ok) return []
    const normalized = normalizeOutput(call.output, shape)
    badRows += normalized.badRows
    return normalized.statements
  })
  const statements = paging === 'page' ? mergePages(outputs) : outputs[0]
  const errors = calls.filter((call) => !call.ok).map((call) => call.error)
  const result = score(truth, statements, names)
  const cost = calls.reduce((sum, call) => sum + call.cost, 0)
  const summary = {
    label,
    route,
    model,
    shape,
    paging,
    mask,
    rep,
    id,
    calls: calls.length,
    failedCalls: errors.length,
    error: errors[0] ?? null,
    finish: [...new Set(calls.map((call) => call.finishReason))].join(','),
    provider: [...new Set(calls.map((call) => call.provider))].join(','),
    seconds: Number(seconds.toFixed(1)),
    cost: Number(cost.toFixed(5)),
    promptTokens: calls.reduce((sum, call) => sum + call.promptTokens, 0),
    completionTokens: calls.reduce((sum, call) => sum + call.completionTokens, 0),
    masked: input.masked,
    inputChars: input.chars,
    badRows,
    ...result,
  }
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ summary, calls, statements }, null, 1))
  appendFileSync(join(OUT, 'runs.jsonl'), `${JSON.stringify(summary)}\n`)
  console.log(
    `${id} ${label}: recall ${result.recall.toFixed(3)} precision ${result.precision.toFixed(3)} rows ${result.matched}/${result.truthRows} (out ${result.outRows}) ` +
      `reconciled ${result.reconciled} selfcheck ${result.selfCheck} $${cost.toFixed(4)} ${seconds.toFixed(1)}s ${errors[0] ?? ''}`,
  )
}

if (!existsSync(join(OUT, 'truth'))) throw new Error('run truth.test.ts first')
const queue = [...docs]
await Promise.all(
  Array.from({ length: Math.min(4, queue.length) }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) await runDoc(id)
  }),
)
