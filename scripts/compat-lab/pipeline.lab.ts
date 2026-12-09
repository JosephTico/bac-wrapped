// Round two of the compatibility-mode experiment: the product's own pathway (`readWithAi` on the device,
// the Worker's `/api/extract` handler called in process, its prompt, schema, validation and checks) on the
// statements in demo-data/, scored against the hand-written parsers.
//
// Paid. Runs only with COMPAT_LAB=1, through the lab's Vitest config (Vite resolves the product's modules):
//   COMPAT_LAB=1 LAB_RUN=<name> LAB_PAIR=production|'<first>,<second>' LAB_IDS=all|id,id [LAB_MODE=pipeline|first]
//     [LAB_TEXT=layout|markdown|conv:<name>] [LAB_PROMPT=base|date|cards|both] [LAB_BUDGET=2] [LAB_FLOOR=1.5] \
//     pnpm exec vitest run --config scripts/compat-lab/vitest.config.ts scripts/compat-lab/pipeline.lab.ts
// `LAB_PAIR=production` takes `AI_MODELS.extractText` from wrangler.jsonc as it stands, efforts included.
// The run stops before a file once it has spent `LAB_BUDGET` dollars, or once the key would keep less than `LAB_FLOOR`.
// `pipeline` runs `readWithAi` as the page does (first reading, checks, second reading on a failed check);
// `first` asks for the first reading only, so pairs and agreement can be composed offline from saved readings.
// Text variants replace the pages the device built, masked the product's way. Prompt variants rewrite the
// system message on its way to OpenRouter. For other people's statements (bcr, bn, promerica) the holder's and
// counterparties' names are replaced by invented ones before sending, for this experiment only.
// Writes raw readings under artifacts/tmp/compat-lab/r2/<run>/ and prints counts only.
import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'vitest'
import type { ParsedStatement } from '../../src/domain/types.ts'
import { layoutPages, maskIdentifiers } from '../../src/parser/compat/text.ts'
import { buildNameMap, markdownPages, OUT, readLines, replaceNames, ROOT } from './lab.ts'
import type { NameMap } from './lab.ts'

const DEMO = join(ROOT, 'demo-data')
const OTHERS = ['bcr', 'bn', 'promerica']
/** The key's limit in dollars; production shares the key, so a run keeps `LAB_FLOOR` of it. */
const KEY_LIMIT = 10

const env = process.env
const run = env.COMPAT_LAB === '1' && existsSync(DEMO)

interface Call {
  model: string
  provider: string | null
  cost: number
  promptTokens: number
  completionTokens: number
  ms: number
  finish: string | null
  status: number
}

interface Reading {
  reading: 'first' | 'second'
  extraction: unknown
  error: string | null
  ms: number
}

interface Store {
  calls: Call[]
}

const store = new AsyncLocalStorage<Store>()

/** Model ids of `LAB_PAIR`, with the lowest effort each accepts (GLM's reasoning cannot be turned off). */
function choice(model: string): Record<string, unknown> {
  return { model, effort: model.startsWith('z-ai/') ? 'minimal' : 'none' }
}

const PROMPT_DATE =
  "- `date`: ISO date of the row's date column. When a table prints two date columns, use the first (the movement or transaction date: fecha de movimiento, fecha de transacción), not the posting date (fecha contable). A date written inside the description text is part of the description, not the row's date. "
const PROMPT_CARDS =
  "- On a card, the payments and credits section can print one payment split into a principal column and an interest column: return it once, with the two parts added. Return each non-zero line of the interest section once as its own interest row, also when the same amount appears inside a payment. Do not return the section's subtotals or the per-card totals as rows.\n"

function rewritePrompt(system: string, variant: string): string {
  let text = system
  if (variant === 'date' || variant === 'both') text = text.replace('- `date`: ISO date. ', PROMPT_DATE)
  if (variant === 'cards' || variant === 'both') text = text.replace('- `date`:', `${PROMPT_CARDS}- \`date\`:`)
  if (text === system && variant !== 'base') throw new Error(`prompt variant ${variant} did not apply`)
  return text
}

/** Measures every OpenRouter call (cost as OpenRouter reports it) and applies the prompt variant. */
function instrumentFetch(variant: string): void {
  const real = globalThis.fetch
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.includes('openrouter.ai/api/v1/chat/completions') || typeof init?.body !== 'string') return real(input, init)
    const body = JSON.parse(init.body) as { model: string; messages: { role: string; content: unknown }[] }
    if (typeof body.messages[0]?.content === 'string') body.messages[0].content = rewritePrompt(body.messages[0].content, variant)
    const started = performance.now()
    const upstream = await real(input, { ...init, body: JSON.stringify(body) })
    // Read whole and handed on as a fresh response: a tee of a large streamed body stalled the Worker's own read.
    const raw = await upstream.text()
    const response = new Response(raw, { status: upstream.status, headers: upstream.headers })
    const payload = parsePayload(raw)
    store.getStore()?.calls.push({
      model: body.model,
      provider: payload?.provider ?? null,
      cost: typeof payload?.usage?.cost === 'number' ? payload.usage.cost : 0,
      promptTokens: payload?.usage?.prompt_tokens ?? 0,
      completionTokens: payload?.usage?.completion_tokens ?? 0,
      ms: performance.now() - started,
      finish: payload?.choices?.[0]?.finish_reason ?? null,
      status: response.status,
    })
    return response
  }
}

interface Payload {
  provider?: string
  usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number }
  choices?: { finish_reason?: string }[]
}

function parsePayload(raw: string): Payload | null {
  try {
    return JSON.parse(raw) as Payload
  } catch {
    return null
  }
}

async function keyUsage(apiKey: string): Promise<number> {
  const response = await fetch('https://openrouter.ai/api/v1/key', { headers: { authorization: `Bearer ${apiKey}` } })
  return ((await response.json()) as { data: { usage: number } }).data.usage
}

function canSpend(usage: number, startUsage: number, budget: number, floor: number): boolean {
  return usage - startUsage < budget - 0.04 && KEY_LIMIT - usage > floor + 0.04
}

/** `AI_MODELS.extractText` as wrangler.jsonc has it now: the array is plain JSON inside the JSONC file. */
function productionPair(): Record<string, unknown>[] {
  const config = readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8')
  const array = /"extractText":\s*(\[[\s\S]*?\])/.exec(config)?.[1]
  if (!array) throw new Error('AI_MODELS.extractText not found in wrangler.jsonc')
  return JSON.parse(array.replace(/\/\/[^\n]*/g, '').replace(/,(\s*[\]}])/g, '$1')) as Record<string, unknown>[]
}

/** Every PDF in demo-data/ with its round-one id (`<folder>-<nn>`, files sorted by name). */
function allFiles(): { id: string; folder: string; path: string }[] {
  return readdirSync(DEMO)
    .filter((folder) => !folder.startsWith('.'))
    .sort()
    .flatMap((folder) =>
      readdirSync(join(DEMO, folder))
        .filter((name) => name.toLowerCase().endsWith('.pdf'))
        .sort()
        .map((name, index) => ({ id: `${folder}-${String(index + 1).padStart(2, '0')}`, folder, path: join(DEMO, folder, name) })),
    )
}

/** Splits a converter's single document into pages under the Worker's per-page cap, on line breaks. */
function chunk(text: string, size = 15_000): string[] {
  const pages: string[] = []
  let page = ''
  for (const line of text.split('\n')) {
    if (page.length + line.length + 1 > size && page) {
      pages.push(page)
      page = ''
    }
    page += `${line}\n`
  }
  if (page.trim()) pages.push(page)
  return pages
}

function textPages(id: string, devicePages: string[], variant: string): string[] {
  if (variant === 'layout') return devicePages
  if (variant === 'markdown') return markdownPages(readLines(id)).map((page) => maskIdentifiers(page).text)
  if (variant.startsWith('conv:')) return chunk(maskIdentifiers(readFileSync(join(OUT, 'conv', variant.slice(5), `${id}.md`), 'utf8')).text)
  throw new Error(`unknown text variant ${variant}`)
}

interface Modules {
  readWithAi(file: File, options: { extract: (input: unknown, options?: { reading?: 'first' | 'second' }) => Promise<unknown> }): Promise<ParsedStatement[]>
  parseStatementFile(file: File): Promise<ParsedStatement[]>
  mapExtraction(extraction: unknown, fileName: string): ParsedStatement[]
  worker: { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> }
}

/** The product's modules, loaded through Vite (extensionless imports, `?url` assets), which this folder's type-check does not follow. */
async function loadModules(): Promise<Modules> {
  const specifiers = ['../../src/parser/index.ts', '../../src/parser/compat/map.ts', '../../worker/index.ts']
  const [parser, map, worker] = (await Promise.all(specifiers.map((specifier) => import(specifier)))) as [
    Pick<Modules, 'readWithAi' | 'parseStatementFile'>,
    Pick<Modules, 'mapExtraction'>,
    { default: Modules['worker'] },
  ]
  return { readWithAi: parser.readWithAi, parseStatementFile: parser.parseStatementFile, mapExtraction: map.mapExtraction, worker: worker.default }
}

test.skipIf(!run)('round two: the product pathway on demo-data', async () => {
  const name = env.LAB_RUN ?? 'baseline'
  const choices = env.LAB_PAIR === 'production' ? productionPair() : (env.LAB_PAIR ?? 'deepseek/deepseek-v4.1-flash,z-ai/glm-5.3-flash').split(',').map(choice)
  const pair = choices.map((entry) => String(entry.model))
  const budget = Number(env.LAB_BUDGET ?? 2)
  const floor = Number(env.LAB_FLOOR ?? 1.5)
  const mode = env.LAB_MODE ?? 'pipeline'
  const textVariant = env.LAB_TEXT ?? 'layout'
  const promptVariant = env.LAB_PROMPT ?? 'base'
  const wanted = (env.LAB_IDS ?? 'all').split(',')
  const files = allFiles().filter((file) => wanted.includes('all') || wanted.includes(file.id))
  const apiKey = /^OPENROUTER_API_KEY=(.*)$/m.exec(readFileSync(join(ROOT, '.dev.vars'), 'utf8'))?.[1]?.trim().replace(/^"|"$/g, '')
  if (!apiKey) throw new Error('OPENROUTER_API_KEY missing from .dev.vars')
  const startUsage = await keyUsage(apiKey)
  let usage = startUsage
  if (!canSpend(usage, startUsage, budget, floor)) throw new Error('the key is at its floor')

  const modules = await loadModules()
  instrumentFetch(promptVariant)
  // The Worker logs one JSON line per call; codes and counts only, but noise here.
  const log = console.log
  console.log = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].startsWith('{"event"')) {
      if (env.LAB_DEBUG === '1' && /"ok":false|api-error/.test(args[0])) process.stdout.write(`${args[0].slice(0, 300)}\n`)
      return
    }
    log(...args)
  }
  const workerEnv = {
    OPENROUTER_API_KEY: apiKey,
    ALLOWED_ORIGINS: '',
    AI_MODELS: { extractText: choices, extractImages: choices },
    EXTRACT_LIMITER: { limit: async () => ({ success: true }) },
  }
  const ctx = { waitUntil() {}, passThroughOnException() {} }

  const dir = join(OUT, 'r2', name)
  mkdirSync(dir, { recursive: true })
  let spent = 0
  const queue = [...files]
  const runOne = async (file: (typeof files)[number]) => {
    const bytes = readFileSync(file.path)
    const truth = await modules.parseStatementFile(new File([bytes], 'statement.pdf'))
    const names: NameMap = OTHERS.includes(file.folder) ? buildNameMap(truth) : { words: new Map() }
    const readings: Reading[] = []
    const extract = async (input: unknown, options: { reading?: 'first' | 'second' } = {}) => {
      const reading = options.reading ?? 'first'
      const text = input as { kind: string; pages: string[] }
      const pages = textPages(file.id, text.pages, textVariant).map((page) => replaceNames(page, names))
      const started = performance.now()
      const response = await modules.worker.fetch(
        new Request('http://lab.local/api/extract', {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: 'http://lab.local' },
          body: JSON.stringify({ kind: 'text', pages, reading }),
        }),
        workerEnv,
        ctx,
      )
      const payload = (await response.json()) as { extraction?: unknown; error?: string }
      readings.push({ reading, extraction: payload.extraction ?? null, error: response.ok ? null : `HTTP ${response.status} ${payload.error ?? ''}`, ms: performance.now() - started })
      if (!response.ok) throw new Error(`extract failed: ${response.status}`)
      return payload.extraction
    }
    const calls: Call[] = []
    const started = performance.now()
    let final: ParsedStatement[] | null = null
    let error: string | null = null
    await store.run({ calls }, async () => {
      try {
        if (mode === 'pipeline') final = await modules.readWithAi(new File([bytes], 'statement.pdf'), { extract })
        else {
          const devicePages = layoutPages(readLines(file.id)).map((page) => maskIdentifiers(page).text)
          final = modules.mapExtraction(await extract({ kind: 'text', pages: devicePages }), 'statement.pdf')
        }
      } catch (caught) {
        error = caught instanceof Error ? `${caught.name}: ${caught.message}`.slice(0, 160) : 'unknown'
      }
    })
    const seconds = (performance.now() - started) / 1000
    const cost = calls.reduce((sum, call) => sum + call.cost, 0)
    spent += cost
    const record = { id: file.id, folder: file.folder, run: name, pair, mode, textVariant, promptVariant, seconds, cost, calls, readings, final, error, truth }
    writeFileSync(join(dir, `${file.id}.json`), JSON.stringify(record))
    process.stdout.write(`${name} ${file.id}: ${calls.length} calls, $${cost.toFixed(4)}, ${seconds.toFixed(1)} s${error ? `, ${error}` : ''}\n`)
  }

  await Promise.all(
    Array.from({ length: Number(env.LAB_PARALLEL ?? 8) }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        if (existsSync(join(dir, `${file.id}.json`))) continue
        if (spent > 0.05) {
          usage = await keyUsage(apiKey)
          spent = 0
        }
        if (!canSpend(usage + spent, startUsage, budget, floor)) {
          log(`${name}: stopped at the budget before ${file.id}`)
          return
        }
        await runOne(file)
      }
    }),
  )
  console.log = log
}, 3_600_000)
