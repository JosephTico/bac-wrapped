import { describe, expect, it } from 'vitest'
import type { Digest } from '../src/ai/types.ts'
import { STORY_IDS } from '../src/stories/ids.ts'
import { bandWords, buildDigestView, shareWords } from './digest-view.ts'
import { NARRATE_SCHEMA, parseNarrateOutput } from './narrate.ts'
import { BadRequest, parseNarrateRequest } from './validate.ts'

const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']

const digest: Digest = {
  year: 2026,
  months: 12,
  totals: { purchases: '1000+', merchants: '201-500', activeDayShare: 0.91 },
  topMerchants: [{ name: 'Automercado', category: 'groceries', visits: '51-100', spendShare: 0.05 }],
  mostVisited: [{ name: 'Uber', visits: '101-200' }],
  categories: [{ id: 'groceries', label: 'Súper', purchases: '101-200', spendShare: 0.36 }],
  monthly: MONTHS.map((mm, i) => ({
    month: `2026-${mm}`,
    spendShare: [0.07, 0.07, 0.08, 0.08, 0.09, 0.08, 0.08, 0.08, 0.09, 0.09, 0.09, 0.1][i],
    topMerchant: 'Automercado',
    topCategory: 'groceries' as const,
    merchants: ['Automercado', 'Café Rojo'],
    abroad: mm === '05' ? 'Madrid, España' : null,
  })),
  peakMonth: '2026-12',
  quietestMonth: '2026-01',
  weekdays: { shares: [0.14, 0.11, 0.13, 0.12, 0.15, 0.17, 0.18], busiest: 6, weekendShare: 0.35 },
  paydayMultiplier: 1.1,
  biggestPurchase: { merchant: 'Iberia', spendShare: 0.02, month: '2026-05' },
  bigNight: null,
  subscriptions: ['Netflix'],
  travel: [{ city: 'Madrid', country: 'ES' }],
  sinpe: { sent: '201-500', received: '51-100', blankShare: 0.4, memos: ['birras'] },
  salary: { paydays: '21-50', raise: { month: '2026-07', percent: 6 }, withheldShare: 0.19 },
}

describe('digest view', () => {
  const view = buildDigestView(digest)

  it('writes weekday, months, shares and bands in words, each comparison with its strength', () => {
    expect(view.text).toContain('Día de la semana con más compras (más que cualquier otro día): domingo, casi una de cada cinco de las compras; ningún día se lleva la mayoría.')
    expect(view.text).toContain('Día con menos compras (aun así hubo compras ese día): martes.')
    expect(view.text).toContain('Compras en fin de semana: algo más de un tercio del total; la mayoría son entre semana.')
    expect(view.text).toContain('Días con alguna compra con tarjeta: casi todos los días (no todos).')
    expect(view.text).toContain('[2026-05] mayo')
    expect(view.text).toContain('[2026-12] diciembre: el mes de más gasto del año')
    expect(view.text).toContain('VIAJE: compras en persona en «Madrid, España»')
    expect(view.text).toContain('«Uber», compras: más de cien')
    expect(view.text).toContain('sin mensaje: cuatro de cada diez. Para decirlo, usá esas mismas palabras ("cuatro de cada diez van sin mensaje"), sin otra cantidad.')
    expect(view.text).toContain('Salario: días de pago: más de veinte; hubo un buen aumento desde julio; antes de llegar, se fue a la Caja y al impuesto cerca de una quinta parte del salario bruto (estimado).')
    // No band label (`101-200`) and no raw share (`0.18`) reaches the model.
    expect(view.text).not.toMatch(/\b(?:\d{1,3}-\d{1,4}|1000\+)(?!\d)|0\.\d/)
  })

  it('lets copy repeat the salary phrases', () => {
    const narrative = parseNarrateOutput(
      { ...base, observations: ['Más de veinte días de pago y hubo un buen aumento.', 'Cerca de una quinta parte se fue antes de llegar.'] },
      digest,
    )!
    expect(narrative.observations).toHaveLength(2)
  })

  it('maps bands and shares to rough phrases', () => {
    expect((['1', '2-5', '6-20', '51-100', '101-200', '201-500', '1000+'] as const).map(bandWords)).toEqual([
      'una sola', 'un puñado', 'más de cinco', 'más de cincuenta', 'más de cien', 'más de doscientas', 'más de mil',
    ])
    expect([0.03, 0.2, 0.36, 0.4, 0.47, 0.97].map(shareWords)).toEqual([
      'casi nada', 'uno de cada cinco', 'algo más de un tercio', 'cuatro de cada diez', 'casi la mitad', 'casi todo',
    ])
  })
})

const base = {
  persona: { title: 'Team delivery', reason: 'Uber te vio más de cien veces este año.' },
  eras: MONTHS.map((mm) => ({ month: `2026-${mm}`, name: `Club ${mm === '05' ? 'madrileño' : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'][Number(mm) - 1]}` })),
  observations: ['El domingo es tu día de compras.'],
  forecast: 'El otro año, más Uber.',
}

describe('narrative checks', () => {
  it('keeps clean copy, including quantity phrases the view states', () => {
    const narrative = parseNarrateOutput(base, digest)!
    expect(narrative.persona?.reason).toBe('Uber te vio más de cien veces este año.')
    expect(narrative.observations).toEqual(['El domingo es tu día de compras.'])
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
    const observations = ['¿Listo para tu año?', 'Maleta lista y tarjeta caliente.', 'Sos el rey del súper.', 'Después del pago te volvés loco.']
    expect(parseNarrateOutput({ ...base, observations }, digest)!.observations).toEqual(['Maleta lista y tarjeta caliente.'])
    expect(parseNarrateOutput({ ...base, persona: { title: 'El de Uber', reason: 'Pedís Uber más que nada.' } }, digest)!.persona).toBeNull()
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

  it('fails only when no era and no observation survives', () => {
    const eras = base.eras.map((era) => ({ ...era, month: '2025-01' }))
    expect(parseNarrateOutput({ ...base, eras, observations: ['Ciento doce viajes.'] }, digest)).toBeNull()
    expect(parseNarrateOutput({ ...base, observations: [] }, digest)!.observations).toEqual([])
    expect(Object.keys(parseNarrateOutput({ ...base, eras }, digest)!.eras)).toEqual([])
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

  it('keeps "harina" in one line only and says "plata" in the rest', () => {
    const narrative = parseNarrateOutput(
      {
        ...base,
        persona: { title: 'Club de la harina', reason: 'La harina se te fue en súper y Uber.' },
        observations: ['Tus harinas viajaron por SINPE.', 'El súper es tu segunda casa.'],
        forecast: 'El otro año, más harina para Uber.',
      },
      digest,
    )!
    expect(narrative.persona).toEqual({ title: 'Club de la harina', reason: 'La plata se te fue en súper y Uber.' })
    expect(narrative.observations).toEqual(['Tus platas viajaron por SINPE.', 'El súper es tu segunda casa.'])
    expect(narrative.forecast).toBe('El otro año, más plata para Uber.')
  })

  it('keeps eras unique and no opening more than twice', () => {
    const names = ['La era a', 'Era b', 'La era c', 'Modo turista en Madrid', 'Modo turista en Bogotá', 'Modo turista en Lima', 'El mes del sushi', 'El mes del gym', 'El mes del cine', 'Modo súper', 'Modo súper', 'Temporada de cine']
    const eras = MONTHS.map((mm, i) => ({ month: `2026-${mm}`, name: names[i] }))
    const narrative = parseNarrateOutput({ ...base, eras }, digest)!
    expect(Object.values(narrative.eras)).toEqual(['La era a', 'Era b', 'Modo turista en Madrid', 'Modo turista en Bogotá', 'El mes del sushi', 'El mes del gym', 'Modo súper', 'Temporada de cine'])
  })

  it('drops lines over their word limit', () => {
    const narrative = parseNarrateOutput(
      {
        ...base,
        persona: { title: 'Team delivery de los domingos', reason: 'Uber te vio más de cien veces este año.' },
        eras: base.eras.map((era, i) => (i === 0 ? { ...era, name: 'El mes del súper y del cafecito' } : era)),
        observations: [
          'Uber fue lo que más visitaste este año, más que cualquier otro comercio de la lista entera.',
          'Uber fue lo que más visitaste este año.',
        ],
        forecast: 'El otro año vas a seguir pidiendo Uber los domingos en la tarde después de almorzar con toda la familia.',
      },
      digest,
    )!
    expect(narrative.persona).toBeNull()
    expect(narrative.eras['2026-01']).toBeUndefined()
    expect(Object.keys(narrative.eras)).toHaveLength(11)
    expect(narrative.observations).toEqual(['Uber fue lo que más visitaste este año.'])
    expect(narrative.forecast).toBeNull()
  })

  it('holds a line about SINPE notes to the share without a note', () => {
    // The fixture has 40 % of SINPE without a note.
    const observations = [
      'Mandaste más de doscientas SINPE, casi todas sin mensaje.',
      'La mayoría de tus SINPE van sin mensaje.',
      'Siempre mandás SINPE sin escribir nada.',
      'Cuatro de cada diez SINPE van sin mensaje.',
    ]
    expect(parseNarrateOutput({ ...base, observations }, digest)!.observations).toEqual(['Cuatro de cada diez SINPE van sin mensaje.'])
    const quiet = { ...digest, sinpe: { ...digest.sinpe!, blankShare: 0.9 } }
    expect(parseNarrateOutput({ ...base, observations: [observations[0], observations[1]] }, quiet)!.observations).toHaveLength(2)
  })

  it('keeps "casi todo" only for days with a high day share or when some share reaches 0.85', () => {
    const observations = ['Comprás casi todos los días.', 'Casi todas tus compras son en el súper.']
    expect(parseNarrateOutput({ ...base, observations }, digest)!.observations).toEqual(['Comprás casi todos los días.'])
    const sparse = { ...digest, totals: { ...digest.totals, activeDayShare: 0.6 } }
    expect(parseNarrateOutput({ ...base, observations }, sparse)!.observations).toEqual([])
    const lopsided = { ...digest, categories: [{ ...digest.categories[0], spendShare: 0.88 }] }
    expect(parseNarrateOutput({ ...base, observations }, lopsided)!.observations).toHaveLength(2)
  })

  it('drops "pase" meaning a ticket and keeps the verb and other passes', () => {
    const observations = [
      'Compraste tus pases para el concierto.',
      'El pase del cine salió carito.',
      'Pase lo que pase, el súper manda.',
      'Que pasés un buen año.',
      'Los pases de fútbol son lo tuyo.',
      'Tus entradas al concierto salieron caritas.',
    ]
    expect(parseNarrateOutput({ ...base, observations }, digest)!.observations).toEqual(observations.slice(2))
  })

  it('drops "dineros"', () => {
    const observations = ['Los dineros se te van rápido.', 'La plata se te va rápido.']
    expect(parseNarrateOutput({ ...base, observations }, digest)!.observations).toEqual(['La plata se te va rápido.'])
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

  it('checks the salary block as bands, a raise month and percent, and a share', () => {
    expect(parseNarrateRequest({ digest }).digest.salary).toEqual({ paydays: '21-50', raise: { month: '2026-07', percent: 6 }, withheldShare: 0.19 })
    expect(parseNarrateRequest({ digest: { ...digest, salary: null } }).digest.salary).toBeNull()
    for (const salary of [
      { paydays: 24, raise: null, withheldShare: 0.2 },
      { paydays: '21-50', raise: true, withheldShare: 0.2 },
      { paydays: '21-50', raise: null, withheldShare: 1.5 },
      { paydays: '21-50', raise: null, withheldShare: 0.2, netCrc: 850000 },
    ]) {
      expect(() => parseNarrateRequest({ digest: { ...digest, salary } })).toThrow(BadRequest)
    }
  })

  it('rejects any amount or exact count, even from an old client', () => {
    const old = [
      { ...digest, totals: { ...digest.totals, spentCrc: 20_503_000 } },
      { ...digest, totals: { purchases: 1308, merchants: '201-500', activeDayShare: 0.91 } },
      { ...digest, topMerchants: [{ ...digest.topMerchants[0], spentCrc: 1_120_000 }] },
      { ...digest, monthly: digest.monthly.map((m) => ({ ...m, spentCrc: 500_000 })) },
      { ...digest, biggestPurchase: { merchant: 'Iberia', amountCrc: 410_000, month: '2026-05' } },
      { ...digest, busiestWeekday: 6 },
      { ...digest, categories: [{ ...digest.categories[0], spendShare: 0.3612 }] },
    ]
    for (const body of old) expect(() => parseNarrateRequest({ digest: body })).toThrow(BadRequest)
  })

  it('asks only for the labels, never for teasers', () => {
    expect(Object.keys(NARRATE_SCHEMA.properties as object).sort()).toEqual(['eras', 'forecast', 'observations', 'persona'])
    expect(STORY_IDS).not.toContain('cashflow')
  })
})
