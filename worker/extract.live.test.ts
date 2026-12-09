/// <reference types="node" />
/**
 * Live check of the image way against the real model, opt-in and paid: runs only with
 * `LIVE_AI=1` and the owner's page images under `artifacts/` (git-ignored). The prompt once
 * told the model to return no statement for "not a statement", and the model judged a
 * summary page that way; only a real call can catch a prompt that makes the model bail out.
 * Run: LIVE_AI=1 pnpm exec vitest run worker/extract.live.test.ts
 */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import worker from './index.ts'

const ROOT = new URL('..', import.meta.url).pathname
const PAGE = `${ROOT}artifacts/tmp/compat-lab/img/normal/bank-02/page-1.png`
const VARS = `${ROOT}.dev.vars`
const live = process.env.LIVE_AI === '1' && existsSync(PAGE) && existsSync(VARS)

describe.skipIf(!live)('image way against the real model', () => {
  it('reads a statement’s summary page as a statement', async () => {
    const key = /^OPENROUTER_API_KEY\s*=\s*"?([^"\n]+)"?/m.exec(readFileSync(VARS, 'utf8'))?.[1].trim()
    const models = JSON.parse(
      readFileSync(`${ROOT}wrangler.jsonc`, 'utf8')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/,(\s*[}\]])/g, '$1'),
    ).vars.AI_MODELS
    const env = {
      EXTRACT_LIMITER: { limit: async () => ({ success: true }) },
      AI_MODELS: models,
      ALLOWED_ORIGINS: '',
      OPENROUTER_API_KEY: key,
    } as unknown as Env
    const request = new Request('https://wrapped.example/api/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://wrapped.example' },
      body: JSON.stringify({ kind: 'images', images: [{ mime: 'image/png', data: readFileSync(PAGE).toString('base64') }], reading: 'first' }),
    }) as Parameters<typeof worker.fetch>[0]
    const response = await worker.fetch(request, env, { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext)
    expect(response.status).toBe(200)
    const { extraction } = (await response.json()) as { extraction: { statements: unknown[] } }
    expect(extraction.statements.length).toBeGreaterThan(0)
  }, 120_000)
})
