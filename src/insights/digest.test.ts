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

  it('rounds colones to the nearest thousand', () => {
    // 12 400 + 8 700 + 15.49 × 500 = 28 845
    expect(digest.totals).toEqual({ purchases: 3, merchants: 2, spentCrc: 29000, averageTicketCrc: 10000, activeDays: 3 })
    expect(digest.topMerchants).toEqual([
      { name: 'Uber Eats', category: 'delivery', count: 2, spentCrc: 21000 },
      { name: 'Netflix', category: 'streaming', count: 1, spentCrc: 8000 },
    ])
    expect(digest.monthly).toEqual([
      { month: '2026-03', spentCrc: 21000, topMerchant: 'Uber Eats', topCategory: 'delivery', merchants: ['Uber Eats'], abroad: null },
      { month: '2026-04', spentCrc: 8000, topMerchant: 'Netflix', topCategory: 'streaming', merchants: ['Netflix'], abroad: null },
    ])
    expect(digest.biggestPurchase).toEqual({ merchant: 'Uber Eats', amountCrc: 12000, month: '2026-03' })
  })

  it('carries SINPE counts and memos, and nothing that identifies the holder', () => {
    expect(digest.sinpe).toEqual({ sent: 1, received: 1, blankShare: 0.5, memos: ['Gallo pinto del domingo'] })
    const json = JSON.stringify(digest)
    for (const secret of ['ANA', 'Ana', 'MORA', '1111', 'CR00', '900000001']) expect(json).not.toContain(secret)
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
    teasers: {
      cover: '  Tu 2026 en un vistazo ',
      'total-spent': 'Gastaste ₡29 000 este año',
      'top-merchant': 'Gastaste ₡31 000 en delivery',
      categories: 'El 73 % fue delivery',
    },
    eras: { '2026-03': ' La era del delivery ', '2026-04': 'La era de 7 series', '2026-09': 'La era fantasma' },
    observations: ['Uno', 'Dos con 2 pedidos', 'Tres con 99 tacos', 'Cuatro', 'Cinco', 'Seis', 'Siete'],
    forecast: 'En 2027 vas a pedir más',
  }
  const clean = sanitizeNarrative(narrative, digest)

  it('drops copy that cites a number missing from the digest', () => {
    expect(clean.teasers).toEqual({
      cover: 'Tu 2026 en un vistazo',
      'total-spent': 'Gastaste ₡29 000 este año',
      categories: 'El 73 % fue delivery',
    })
    expect(clean.eras).toEqual({ '2026-03': 'La era del delivery' })
    expect(clean.observations).toEqual(['Uno', 'Dos con 2 pedidos', 'Cuatro', 'Cinco', 'Seis'])
  })

  it('accepts thousands written as `mil` and the year after the digest', () => {
    expect(sanitizeNarrative({ ...narrative, forecast: 'Unos 29 mil en delivery' }, digest).forecast).toBe('Unos 29 mil en delivery')
    expect(clean.forecast).toBe('En 2027 vas a pedir más')
    expect(sanitizeNarrative({ ...narrative, forecast: 'En 2031 todo cambia' }, digest).forecast).toBeNull()
  })

  it('trims the persona', () => {
    expect(clean.persona).toEqual({ title: 'Team delivery', reason: 'Pediste 2 veces.' })
  })

  it('drops a question, a guess-dare, a bare subject, a withholding remark and any quiz teaser', () => {
    const teasers: Narrative['teasers'] = {
      'top-merchant': 'A ver si te acordás del lugar que más te cobró.',
      'big-night': 'Mirá esto.',
      travel: '¿Dónde anduvo tu tarjeta?',
      salary: 'Spoiler: hubo aumento.',
      persona: 'Tu forma de gastar tiene un nombre y ya te lo vamos a decir.',
      people: 'No te lo digo todavía.',
      quiz: 'Tu propio año te va a tomar examen.',
      regular: 'Hubo un lugar que te vio más que tu propia casa.',
    }
    expect(sanitizeNarrative({ ...narrative, teasers }, digest).teasers).toEqual({
      regular: 'Hubo un lugar que te vio más que tu propia casa.',
    })
  })

  it('keeps only the first sentence of a teaser, and drops it when that sentence is hollow', () => {
    const teasers: Narrative['teasers'] = {
      people: 'Alguien te mandó más harina que nadie. No te lo digo.',
      subscriptions: 'Te cobran aunque no te acordés. Adiviná cuántas.',
      'big-night': 'Ya vas a ver. Una noche se llevó el premio.',
      travel: '¡Esperate! Tu tarjeta anduvo paseando.',
      regular: 'Hubo un lugar… que te vio más que tu casa.',
    }
    expect(sanitizeNarrative({ ...narrative, teasers }, digest).teasers).toEqual({
      people: 'Alguien te mandó más harina que nadie.',
      subscriptions: 'Te cobran aunque no te acordés.',
      regular: 'Hubo un lugar… que te vio más que tu casa.',
    })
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
  const base: Narrative = { persona: null, teasers: {}, eras: {}, observations: [], forecast: null }

  it('nulls a persona that cites an unknown number or is empty', () => {
    expect(sanitizeNarrative({ ...base, persona: { title: 'Team delivery', reason: 'Pediste 40 veces.' } }, digest).persona).toBeNull()
    expect(sanitizeNarrative({ ...base, persona: { title: '  ', reason: 'Pediste 2 veces.' } }, digest).persona).toBeNull()
    expect(sanitizeNarrative(base, digest)).toEqual(base)
  })
})
