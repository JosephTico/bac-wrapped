import { describe, expect, it } from 'vitest'
import type { Digest } from '../ai/types'
import { buildDigest, sanitizeNarrative } from './digest'
import type { Narrative } from './types'
import { BANK_CRC, CARD_A, purchase, sinpe, statementSet } from './testing'
import { buildWrapped } from './wrapped'

function data() {
  return buildWrapped(
    statementSet(
      [CARD_A, BANK_CRC],
      [
        purchase('2026-03-01', 'DLC*UBER EATS_ SAN', 12400),
        purchase('2026-03-02', 'DLC*UBER EATS_ SAN', 8700),
        purchase('2026-04-03', 'NETFLIX.COM', 15.49, { currency: 'USD', place: 'LOS GATOS' }),
        sinpe('2026-03-05', 2500, 'out', 'Gallo pinto del domingo'),
        sinpe('2026-03-06', 4000, 'in'),
      ],
      'ANA MORA SOLIS',
    ),
  )
}

describe('buildDigest', () => {
  const digest = buildDigest(data())

  it('turns amounts into shares of the year and counts into bands', () => {
    // 12 400 + 8 700 + 15.49 × 500 = 28 845 spent in three purchases on three of the 34 days covered.
    expect(digest.totals).toEqual({ purchases: '2-5', merchants: '2-5', activeDayShare: 0.09 })
    expect(digest.topMerchants).toEqual([
      { name: 'Uber Eats', category: 'delivery', visits: '2-5', spendShare: 0.73 },
      { name: 'Netflix', category: 'streaming', visits: '1', spendShare: 0.27 },
    ])
    expect(digest.monthly).toEqual([
      { month: '2026-03', spendShare: 0.73, topMerchant: 'Uber Eats', topCategory: 'delivery', merchants: ['Uber Eats'], abroad: null },
      { month: '2026-04', spendShare: 0.27, topMerchant: 'Netflix', topCategory: 'streaming', merchants: ['Netflix'], abroad: null },
    ])
    expect([digest.peakMonth, digest.quietestMonth]).toEqual(['2026-03', '2026-04'])
    expect(digest.biggestPurchase).toEqual({ merchant: 'Uber Eats', spendShare: 0.43, month: '2026-03' })
  })

  it('carries SINPE bands and memos, and nothing that identifies the holder', () => {
    expect(digest.sinpe).toEqual({ sent: '1', received: '1', blankShare: 0.5, memos: ['Gallo pinto del domingo'] })
    const json = JSON.stringify(digest)
    for (const secret of ['ANA', 'Ana', 'MORA', '1111', 'CR00', '900000001']) expect(json).not.toContain(secret)
  })

  it('lets no amount and no exact count leave the device', () => {
    // Distinctive figures: 37 purchases of 12 345,67 at one merchant, 23 at another, odd dollar charges, 13 SINPE.
    const rows = [
      ...Array.from({ length: 37 }, (_, i) => purchase(`2026-05-${String((i % 28) + 1).padStart(2, '0')}`, 'SODA LA PRUEBA_ SAN', 12345.67)),
      ...Array.from({ length: 23 }, (_, i) => purchase(`2026-06-${String((i % 28) + 1).padStart(2, '0')}`, 'FERRETERIA UNICA_ SAN', 98765)),
      purchase('2026-06-29', 'NETFLIX.COM', 17.31, { currency: 'USD', place: 'LOS GATOS' }),
      ...Array.from({ length: 13 }, (_, i) => sinpe(`2026-05-${String(i + 1).padStart(2, '0')}`, 4321, 'out', 'pizza')),
    ]
    const wrapped = buildWrapped(statementSet([CARD_A, BANK_CRC], rows), { crcPerUsd: 517 })
    const json = JSON.stringify(buildDigest(wrapped))
    const figures = [
      wrapped.totals.purchases, wrapped.totals.merchants, wrapped.totals.activeDays, 37, 23, 13,
      12345.67, 456789.79, 98765, 2271595, 17.31, 4321, 56173,
      Math.round(wrapped.totals.spent.totalCrc), Math.round(wrapped.totals.averageTicketCrc),
    ]
    for (const figure of figures) {
      expect(json, String(figure)).not.toMatch(new RegExp(`(?<![\\d.])${String(figure).replace('.', '\\.')}(?![\\d])`))
    }
    expect(json).not.toMatch(/Crc|amount|count"/i)
  })

  it('stays within the Worker caps for long names and memos', () => {
    const long = buildWrapped(
      statementSet(
        [CARD_A, BANK_CRC],
        [
          purchase('2026-05-01', 'X'.repeat(25), 1000, { place: 'SAN JOSE' }),
          sinpe('2026-05-02', 100, 'out', `Memo ${'muy '.repeat(40)}largo`),
        ],
      ),
      { merchants: [{ key: 'X'.repeat(25), name: 'N'.repeat(90), category: 'other', online: false, country: 'CR', city: null }] },
    )
    const capped = buildDigest(long)
    expect(capped.topMerchants[0].name).toHaveLength(60)
    expect(capped.sinpe!.memos[0].length).toBeLessThanOrEqual(80)
  })
})

describe('sanitizeNarrative', () => {
  const digest: Digest = buildDigest(data())
  const narrative: Narrative = {
    persona: { title: '  Team delivery ', reason: ' Pediste 2 veces. ' },
    eras: { '2026-03': ' La era del delivery ', '2026-04': 'La era de 7 series', '2026-09': 'La era fantasma' },
    observations: ['Uno', 'Dos con 2 pedidos', 'Tres con 99 tacos', 'Cuatro', 'Cinco', 'Seis', 'Siete'],
    forecast: 'En 2027 vas a pedir más',
  }
  const clean = sanitizeNarrative(narrative, digest)

  it('drops copy that cites a number missing from the digest', () => {
    expect(clean.eras).toEqual({ '2026-03': 'La era del delivery' })
    expect(clean.observations).toEqual(['Uno', 'Dos con 2 pedidos', 'Cuatro', 'Cinco', 'Seis'])
  })

  it('accepts shares as percents and the year after the digest, never an amount', () => {
    expect(sanitizeNarrative({ ...narrative, forecast: 'El 73 % fue delivery' }, digest).forecast).toBe('El 73 % fue delivery')
    expect(sanitizeNarrative({ ...narrative, forecast: 'Unos 29 mil en delivery' }, digest).forecast).toBeNull()
    expect(clean.forecast).toBe('En 2027 vas a pedir más')
    expect(sanitizeNarrative({ ...narrative, forecast: 'En 2031 todo cambia' }, digest).forecast).toBeNull()
  })

  it('trims the persona', () => {
    expect(clean.persona).toEqual({ title: 'Team delivery', reason: 'Pediste 2 veces.' })
  })
})

describe('digest privacy', () => {
  it('sends only SINPE memos that are not a name', () => {
    const data = buildWrapped(
      statementSet(
        [BANK_CRC],
        [
          sinpe('2026-03-01', 1000, 'out', 'Maria Fernanda Solis'),
          sinpe('2026-03-02', 1000, 'out', 'ENTRADAS CONCIERTO'),
          sinpe('2026-03-03', 1000, 'out', 'Juan de la Cruz'),
          sinpe('2026-03-04', 1000, 'in', 'Para Ana con cariño'),
          sinpe('2026-03-05', 1000, 'out', 'pizza del viernes'),
          sinpe('2026-03-06', 1000, 'out', 'Gallo pinto del domingo'),
          sinpe('2026-03-07', 1000, 'out', 'Birra'),
        ],
        'ANA MORA SOLIS',
      ),
    )
    expect(data.sinpe!.memos).toHaveLength(7)
    expect(buildDigest(data).sinpe!.memos.sort()).toEqual(['Birra', 'Gallo pinto del domingo', 'pizza del viernes'])
  })
})

describe('sanitizeNarrative nullable fields', () => {
  const digest = buildDigest(data())
  const base: Narrative = { persona: null, eras: {}, observations: [], forecast: null }

  it('nulls a persona that cites an unknown number or is empty', () => {
    expect(sanitizeNarrative({ ...base, persona: { title: 'Team delivery', reason: 'Pediste 40 veces.' } }, digest).persona).toBeNull()
    expect(sanitizeNarrative({ ...base, persona: { title: '  ', reason: 'Pediste 2 veces.' } }, digest).persona).toBeNull()
    expect(sanitizeNarrative(base, digest)).toEqual(base)
  })
})
