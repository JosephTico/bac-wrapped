import { describe, expect, it } from 'vitest'
import { listMerchants, listUnknownMerchants, lookupMerchantRule } from './merchants'
import type { MerchantInfo } from './types'
import { CARD_A, purchase, refund, statementSet, tax } from './testing'
import { buildWrapped } from './wrapped'

function sample() {
  return statementSet(
    [CARD_A],
    [
      purchase('2026-04-01', 'DLC*UBER RIDES_ SAN', 4000),
      purchase('2026-04-02', 'DLO*SERV UBER RIDES CACIU', 6, { currency: 'USD', place: 'DAD DE' }),
      purchase('2026-04-03', 'UBER *TRIP HELP.UBER.CVor', 3, { currency: 'USD', place: 'den_ NLD' }),
      purchase('2026-04-04', 'DLC*UBER RIDES_ SAN', 2500),
      purchase('2026-04-04', 'UBER *TRIP_ HEL', 1000, { place: 'P.UBER.CO_' }),
      purchase('2026-04-05', 'TALLER DE CERAMICA LOS ROBLES', 60000, { place: 'SAN JOSE' }),
      tax('2026-04-05', 'IVA -TALLER DE CERAMICA', 7800, { place: 'LOS ROBLES' }),
      purchase('2026-04-06', 'HELADERIA POLAR_ SAN', 2000),
      refund('2026-04-07', 'HELADERIA POLAR_ SAN', 2000),
    ],
  )
}

describe('listMerchants', () => {
  it('returns one query per merchant, highest spend first, with its most common descriptors and place', () => {
    expect(listMerchants(sample())).toEqual([
      {
        key: 'TALLER DE CERAMICA LOS ROBLES',
        descriptors: ['TALLER DE CERAMICA LOS ROBLES'],
        place: 'SAN JOSE',
        currencies: ['CRC'],
      },
      {
        key: 'UBER',
        descriptors: ['DLC*UBER RIDES_ SAN', 'DLO*SERV UBER RIDES CACIU', 'UBER *TRIP HELP.UBER.CVor'],
        place: 'JOSE_ CRI',
        currencies: ['CRC', 'USD'],
      },
      { key: 'HELADERIA POLAR', descriptors: ['HELADERIA POLAR_ SAN'], place: 'JOSE_ CRI', currencies: ['CRC'] },
    ])
  })

  it('bills a tax row to the merchant whose name it cuts short', () => {
    const data = buildWrapped(sample())
    const taller = data.merchants!.bySpend.find((m) => m.key === 'TALLER DE CERAMICA LOS ROBLES')!
    expect(taller.total.crc).toBe(67800)
    expect(taller.count).toBe(1)
  })
})

describe('merchant rules', () => {
  it('looks up a rule by key', () => {
    expect(lookupMerchantRule('UBER EATS')).toEqual({
      key: 'UBER EATS',
      name: 'Uber Eats',
      category: 'delivery',
      online: false,
      country: null,
      city: null,
    })
    expect(lookupMerchantRule('TALLER DE CERAMICA LOS ROBLES')).toBeNull()
  })

  it('returns a copy callers may change', () => {
    lookupMerchantRule('UBER')!.name = 'changed'
    expect(lookupMerchantRule('UBER')!.name).toBe('Uber')
  })

  it('sends only merchants without a rule to the AI', () => {
    expect(listUnknownMerchants(sample()).map((q) => q.key)).toEqual(['TALLER DE CERAMICA LOS ROBLES', 'HELADERIA POLAR'])
  })
})

describe('merchant precedence in buildWrapped', () => {
  const ai: MerchantInfo[] = [
    { key: 'UBER', name: 'Uber según IA', category: 'other', online: true, country: null, city: null },
    { key: 'TALLER DE CERAMICA LOS ROBLES', name: 'Taller Los Robles', category: 'education', online: false, country: 'CR', city: 'San José' },
  ]
  const byKey = (info?: MerchantInfo[]) =>
    new Map(buildWrapped(sample(), info ? { merchants: info } : {}).merchants!.bySpend.map((m) => [m.key, m]))

  it('prefers the rule over the AI', () => {
    expect(byKey(ai).get('UBER')).toMatchObject({ name: 'Uber', category: 'transport', online: false })
  })

  it('prefers the AI over the heuristic guess', () => {
    expect(byKey(ai).get('TALLER DE CERAMICA LOS ROBLES')).toMatchObject({ name: 'Taller Los Robles', category: 'education' })
  })

  it('falls back to the heuristic guess', () => {
    expect(byKey().get('TALLER DE CERAMICA LOS ROBLES')).toMatchObject({
      name: 'Taller de Ceramica los Robles',
      category: 'other',
      online: false,
    })
  })
})
