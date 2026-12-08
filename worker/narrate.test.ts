import { describe, expect, it } from 'vitest'
import type { Digest } from '../src/ai/types.ts'
import { STORY_IDS } from '../src/stories/ids.ts'
import { buildDigestView, magnitude, shareWords } from './digest-view.ts'
import { NARRATE_SCHEMA, parseNarrateOutput, TEASER_STORY_IDS } from './narrate.ts'
import { BadRequest, parseNarrateRequest } from './validate.ts'

const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']

const digest: Digest = {
  year: 2026,
  months: 12,
  totals: { purchases: 1308, merchants: 419, spentCrc: 20_503_000, averageTicketCrc: 17_000, activeDays: 331 },
  topMerchants: [{ name: 'Automercado', category: 'groceries', count: 64, spentCrc: 1_120_000 }],
  mostVisited: [{ name: 'Uber', count: 112 }],
  categories: [{ id: 'groceries', label: 'Súper', count: 150, share: 0.36 }],
  monthly: MONTHS.map((mm, i) => ({
    month: `2026-${mm}`,
    spentCrc: 500_000 + i * 10_000,
    topMerchant: 'Automercado',
    topCategory: 'groceries' as const,
    merchants: ['Automercado', 'Café Rojo'],
    abroad: mm === '05' ? 'Madrid, España' : null,
  })),
  busiestWeekday: 6,
  weekendShare: 0.36,
  paydayMultiplier: 1.1,
  biggestPurchase: { merchant: 'Iberia', amountCrc: 410_000, month: '2026-05' },
  bigNight: null,
  subscriptions: ['Netflix'],
  travel: [{ city: 'Madrid', country: 'ES' }],
  sinpe: { sent: 210, received: 95, blankShare: 0.4, memos: ['birras'] },
  salary: { paydays: 24, raise: true, withheldShare: 0.19 },
}

describe('digest view', () => {
  const view = buildDigestView(digest)

  it('writes weekday, months, shares and counts in words, with no amount', () => {
    expect(view.text).toContain('Día de la semana con más compras: domingo.')
    expect(view.text).toContain('[2026-05] mayo')
    expect(view.text).toContain('VIAJE: compras en persona en «Madrid, España»')
    expect(view.text).toContain('Compras en fin de semana: algo más de un tercio del total.')
    expect(view.text).toContain('«Uber», visitas: más de cien')
    expect(view.text).toContain('Lugares fuera de Costa Rica con compras en persona: «Madrid, España»')
    expect(view.text).toContain('Salario: días de pago: más de veinte; hubo aumento; antes de llegar, se fue a la Caja y al impuesto cerca de una quinta parte del salario bruto (estimado).')
    for (const figure of ['20503000', '1308', '112', '0.36', '410000', '0.19']) expect(view.text).not.toContain(figure)
  })

  it('lets copy repeat the salary phrases', () => {
    const narrative = parseNarrateOutput(
      { ...base, observations: ['Más de veinte días de pago y hubo aumento: la quincena te quiere.', 'Cerca de una quinta parte se fue antes de llegar.'] },
      digest,
    )!
    expect(narrative.observations).toHaveLength(2)
  })

  it('maps counts and shares to rough phrases', () => {
    expect([1, 7, 15, 88, 112, 419, 1308, 2500].map(magnitude)).toEqual([
      'una sola', 'un puñado', 'más de diez', 'más de cincuenta', 'más de cien', 'cientos', 'más de mil', 'miles',
    ])
    expect([0.03, 0.2, 0.36, 0.4, 0.47, 0.97].map(shareWords)).toEqual([
      'casi nada', 'uno de cada cinco', 'algo más de un tercio', 'cuatro de cada diez', 'casi la mitad', 'casi todo',
    ])
  })
})

const base = {
  persona: { title: 'Team delivery', reason: 'Uber te vio más de cien veces este año.' },
  teasers: Object.fromEntries(STORY_IDS.map((id) => [id, `Agarrate, que viene ${id}.`])),
  eras: MONTHS.map((mm) => ({ month: `2026-${mm}`, name: `Temporada ${mm === '05' ? 'madrileña' : `de ${['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'][Number(mm) - 1]}`}` })),
  observations: ['El domingo es tu día de compras.'],
  forecast: 'El otro año, más Uber.',
}

describe('narrative checks', () => {
  it('keeps clean copy, including quantity phrases the view states', () => {
    const narrative = parseNarrateOutput(base, digest)!
    expect(narrative.persona?.reason).toBe('Uber te vio más de cien veces este año.')
    expect(Object.keys(narrative.teasers)).toEqual([...TEASER_STORY_IDS])
    expect(Object.keys(narrative.eras)).toHaveLength(12)
  })

  it('drops lines with exact quantities in digits or words', () => {
    const narrative = parseNarrateOutput(
      { ...base, observations: ['Ciento doce viajes en Uber.', 'Ochenta y ocho visitas.', 'Gastaste 20 503 000.', 'Cuatro suscripciones.', 'Doce meses de súper.'] },
      digest,
    )!
    expect(narrative.observations).toEqual(['Doce meses de súper.'])
  })

  it('drops gendered address but not adjectives about things', () => {
    const teasers = { ...base.teasers, cover: '¿Listo para tu año?', purchases: 'Maleta lista y tarjeta caliente.', regular: 'Sos el rey del súper.' }
    const narrative = parseNarrateOutput({ ...base, teasers }, digest)!
    expect(narrative.teasers.cover).toBeUndefined()
    expect(narrative.teasers.regular).toBeUndefined()
    expect(narrative.teasers.purchases).toBe('Maleta lista y tarjeta caliente.')
  })

  it('nulls a failing persona or forecast and keeps the rest', () => {
    const narrative = parseNarrateOutput(
      { ...base, persona: { title: 'Rey del súper', reason: 'Por el súper.' }, forecast: 'El otro año, 300 viajes en Uber.' },
      digest,
    )!
    expect(narrative.persona).toBeNull()
    expect(narrative.forecast).toBeNull()
    expect(narrative.observations).toEqual(['El domingo es tu día de compras.'])
    expect(Object.keys(narrative.eras)).toHaveLength(12)
  })

  it('fails only when no teaser, era or observation survives', () => {
    const teasers = Object.fromEntries(STORY_IDS.map((id) => [id, `Gastaste 300 en ${id}.`]))
    const eras = base.eras.map((era) => ({ ...era, month: '2025-01' }))
    expect(parseNarrateOutput({ ...base, teasers, eras, observations: ['Ciento doce viajes.'] }, digest)).toBeNull()
    expect(parseNarrateOutput({ ...base, teasers, observations: [] }, digest)!.observations).toEqual([])
  })

  it('removes the view’s guillemets from every line', () => {
    const narrative = parseNarrateOutput(
      {
        ...base,
        persona: { title: 'Club de «Uber»', reason: 'Entre «Uber» y «Uber Eats» se fue el año.' },
        observations: ['«Café Rojo» ya te guarda mesa.'],
        forecast: 'Más «Uber» el otro año.',
      },
      digest,
    )!
    expect(narrative.persona).toEqual({ title: 'Club de Uber', reason: 'Entre Uber y Uber Eats se fue el año.' })
    expect(narrative.observations).toEqual(['Café Rojo ya te guarda mesa.'])
    expect(narrative.forecast).toBe('Más Uber el otro año.')
  })

  it('keeps a teaser’s first sentence and drops questions, guess-dares, bare subjects, withholding tags and any quiz teaser', () => {
    const teasers = {
      ...base.teasers,
      subscriptions: 'Te cobran aunque no te acordés. Adiviná cuántas.',
      people: 'Alguien te mandó más harina que nadie. No te lo digo.',
      'top-merchant': 'A ver si te acordás del lugar que más te cobró.',
      'big-night': 'Agarrate antes de ver esto.',
      salary: 'Ya vas a ver lo de tus días de pago.',
      quiz: 'Tu propio año te va a tomar examen.',
      regular: 'Hubo un lugar que te vio más que tu propia casa.',
      travel: '¿Dónde anduvo tu tarjeta este año?',
    }
    const narrative = parseNarrateOutput({ ...base, teasers }, digest)!
    expect(narrative.teasers.subscriptions).toBe('Te cobran aunque no te acordés.')
    expect(narrative.teasers.people).toBe('Alguien te mandó más harina que nadie.')
    for (const id of ['top-merchant', 'travel', 'big-night', 'salary'] as const) expect(narrative.teasers[id]).toBeUndefined()
    expect(narrative.teasers.quiz).toBeUndefined()
    expect(narrative.teasers.regular).toBe(teasers.regular)
  })

  it('keeps "harina" in one line only and says "plata" in the rest', () => {
    const narrative = parseNarrateOutput(
      {
        ...base,
        teasers: { ...base.teasers, people: 'Alguien te mandó más harina que nadie.', salary: 'Harina que entra, harina que sale.' },
        observations: ['Tus harinas viajaron por SINPE.', 'El súper es tu segunda casa.'],
        forecast: 'El otro año, más harina para Uber.',
      },
      digest,
    )!
    expect(narrative.teasers.people).toBe('Alguien te mandó más harina que nadie.')
    expect(narrative.teasers.salary).toBe('Plata que entra, plata que sale.')
    expect(narrative.observations).toEqual(['Tus platas viajaron por SINPE.', 'El súper es tu segunda casa.'])
    expect(narrative.forecast).toBe('El otro año, más plata para Uber.')
  })

  it('keeps eras unique and at most three named "La era"', () => {
    const eras = MONTHS.map((mm, i) => ({ month: `2026-${mm}`, name: i < 6 ? `La era ${'abcdef'[i]}` : 'Modo súper' }))
    const narrative = parseNarrateOutput({ ...base, eras }, digest)!
    expect(Object.values(narrative.eras)).toEqual(['La era a', 'La era b', 'La era c', 'Modo súper'])
  })
})

describe('digest validation', () => {
  it('requires the month merchants and trip fields', () => {
    const monthly = digest.monthly.map(({ merchants: _merchants, ...rest }) => rest)
    expect(() => parseNarrateRequest({ digest: { ...digest, monthly } })).toThrow(BadRequest)
    const tooMany = digest.monthly.map((m) => ({ ...m, merchants: ['a', 'b', 'c', 'd'] }))
    expect(() => parseNarrateRequest({ digest: { ...digest, monthly: tooMany } })).toThrow(BadRequest)
    expect(parseNarrateRequest({ digest }).digest.monthly[4].abroad).toBe('Madrid, España')
  })

  it('checks the salary block and rejects the retired payroll count', () => {
    expect(parseNarrateRequest({ digest }).digest.salary).toEqual({ paydays: 24, raise: true, withheldShare: 0.19 })
    expect(parseNarrateRequest({ digest: { ...digest, salary: null } }).digest.salary).toBeNull()
    for (const salary of [{ paydays: 24, raise: 'yes', withheldShare: 0.2 }, { paydays: 24, raise: true, withheldShare: 1.5 }, { paydays: 2.5, raise: false, withheldShare: null }]) {
      expect(() => parseNarrateRequest({ digest: { ...digest, salary } })).toThrow(BadRequest)
    }
    const { salary: _salary, ...legacy } = digest
    expect(() => parseNarrateRequest({ digest: { ...legacy, payrollCount: 24 } })).toThrow(BadRequest)
  })

  it('asks for a teaser for every story but the quiz', () => {
    expect(NARRATE_SCHEMA.properties).toMatchObject({ teasers: { required: STORY_IDS.filter((id) => id !== 'quiz') } })
    expect(STORY_IDS).not.toContain('cashflow')
  })
})
