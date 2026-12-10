import { afterEach, describe, expect, it, vi } from 'vitest'
import { readTableStructure, TABLE_LIMITS, TableError } from './table'
import type { TableSample } from './table'

afterEach(() => vi.unstubAllGlobals())

const sample: TableSample = { head: [['Fecha', 'Descripción', 'Monto']], tail: [], rows: 1, examples: [['02/03/2026', 'COMPRA', '-1.000,00']] }
const structure = { first_data_row: 1, reading: 'second' }

describe('readTableStructure', () => {
  it('posts the sample with the reading and returns the structure', async () => {
    const upstream = vi.fn(async (_path: string, _init: RequestInit) => new Response(JSON.stringify({ structure })))
    vi.stubGlobal('fetch', upstream)
    expect(await readTableStructure(sample, { reading: 'second' })).toEqual(structure)
    expect(upstream.mock.calls[0][0]).toBe('/api/table')
    expect(JSON.parse(upstream.mock.calls[0][1].body as string)).toEqual({ ...sample, reading: 'second' })
  })

  it('refuses over the limits before sending anything', async () => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const over: TableSample[] = [
      { ...sample, head: Array.from({ length: TABLE_LIMITS.headRows + 1 }, () => ['a']) },
      { ...sample, examples: [Array.from({ length: TABLE_LIMITS.columns + 1 }, () => 'a')] },
      { ...sample, examples: [['a'.repeat(TABLE_LIMITS.charsPerCell + 1)]] },
      { ...sample, examples: Array.from({ length: 40 }, () => Array.from({ length: 6 }, () => 'a'.repeat(TABLE_LIMITS.charsPerCell))) },
    ]
    for (const input of over) await expect(readTableStructure(input)).rejects.toMatchObject({ code: 'too-large' })
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    [422, 'not-a-list', 'not-a-list'],
    [413, 'too-large', 'too-large'],
    [429, 'rate-limited', 'rate-limited'],
    [502, 'upstream', 'unavailable'],
    [503, 'unavailable', 'unavailable'],
    [400, 'bad-request', 'unavailable'],
  ])('maps a %s %s answer to %s', async (status, error, code) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error }), { status })))
    await expect(readTableStructure(sample)).rejects.toEqual(new TableError(code as TableError['code']))
  })

  it('rethrows the abort as the caller’s own error, and a network failure as unavailable', async () => {
    const controller = new AbortController()
    const reason = new DOMException('cancelled', 'AbortError')
    vi.stubGlobal('fetch', vi.fn(async () => {
      controller.abort(reason)
      throw reason
    }))
    await expect(readTableStructure(sample, { signal: controller.signal })).rejects.toBe(reason)
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    await expect(readTableStructure(sample)).rejects.toMatchObject({ code: 'unavailable' })
  })
})
