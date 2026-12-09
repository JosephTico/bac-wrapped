import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXTRACT_LIMITS, ExtractError, extractStatements } from './extract'

afterEach(() => vi.unstubAllGlobals())

const extraction = { statements: [], reading: 'first', compact: false, dropped: { rows: 0, balances: 0, statements: 0 } }

describe('extractStatements', () => {
  it('posts the input with the reading and returns the extraction', async () => {
    const upstream = vi.fn(async (_path: string, _init: RequestInit) => new Response(JSON.stringify({ extraction })))
    vi.stubGlobal('fetch', upstream)
    expect(await extractStatements({ kind: 'text', pages: ['a'] }, { reading: 'second' })).toEqual(extraction)
    expect(upstream.mock.calls[0][0]).toBe('/api/extract')
    expect(JSON.parse(upstream.mock.calls[0][1].body as string)).toEqual({ kind: 'text', pages: ['a'], reading: 'second' })
  })

  it('refuses over the limits before sending anything', async () => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    await expect(extractStatements({ kind: 'text', pages: Array.from({ length: EXTRACT_LIMITS.pages + 1 }, () => 'a') })).rejects.toMatchObject({ code: 'too-many-pages' })
    await expect(extractStatements({ kind: 'text', pages: ['a'.repeat(EXTRACT_LIMITS.charsPerPage + 1)] })).rejects.toMatchObject({ code: 'too-large' })
    await expect(extractStatements({ kind: 'images', images: [{ mime: 'image/png', data: 'A'.repeat(2_100_000) }] })).rejects.toMatchObject({ code: 'too-large' })
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    [413, 'too-large', 'too-large'],
    [413, 'too-many-pages', 'too-many-pages'],
    [429, 'rate-limited', 'rate-limited'],
    [422, 'too-long', 'too-long'],
    [422, 'not-a-statement', 'not-a-statement'],
    [502, 'upstream', 'unavailable'],
    [503, 'unavailable', 'unavailable'],
    [400, 'bad-request', 'unavailable'],
  ])('maps a %s %s answer to %s', async (status, error, code) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error }), { status })))
    await expect(extractStatements({ kind: 'text', pages: ['a'] })).rejects.toEqual(new ExtractError(code as ExtractError['code']))
  })

  it('rethrows the abort as the caller’s own error, and a network failure as unavailable', async () => {
    const controller = new AbortController()
    const reason = new DOMException('cancelled', 'AbortError')
    vi.stubGlobal('fetch', vi.fn(async () => {
      controller.abort(reason)
      throw reason
    }))
    await expect(extractStatements({ kind: 'text', pages: ['a'] }, { signal: controller.signal })).rejects.toBe(reason)
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    await expect(extractStatements({ kind: 'text', pages: ['a'] })).rejects.toMatchObject({ code: 'unavailable' })
  })
})
