import { describe, expect, it } from 'vitest'
import type { Transaction } from '../domain/types'
import type { MerchantInfo } from './types'
import { buildDigest } from './digest'
import { CATEGORY_LABELS } from './labels'
import { buildWrapped } from './wrapped'
import { BANK_CRC, BANK_USD, CARD_A, CARD_B, bankRow, purchase, refund, sinpe, statementSet, tax, tx } from './testing'

const AI: MerchantInfo[] = [
  { key: 'LA PARRILLA FELIZ', name: 'La Parrilla Feliz', category: 'restaurants', online: false, country: 'CR', city: 'San José' },
  { key: 'BAR LUNA', name: 'Bar Luna', category: 'bars', online: false, country: 'CR', city: 'San José' },
]

/** Three months on two cards and a colones account. Hand-computed figures in the tests below. */
function fullYear() {
  const card = [
    purchase('2026-01-05', 'DLC*UBER RIDES_ SAN', 5000),
    purchase('2026-01-10', 'NETFLIX.COM', 10, { currency: 'USD', place: 'LOS GATOS' }),
    tax('2026-01-10', 'IVA -NETFLIX.COM LOS GATO', 1.3, { currency: 'USD', place: 'S' }),
    purchase('2026-02-10', 'NETFLIX.COM', 10, { currency: 'USD', place: 'LOS GATOS' }),
    purchase('2026-03-10', 'NETFLIX.COM', 10.5, { currency: 'USD', place: 'LOS GATOS' }),
    purchase('2026-01-15', 'SPOTIFY P1A2B3C4D5 684488', 6, { currency: 'USD', place: 'STOCKHOLM' }),
    purchase('2026-02-15', 'SPOTIFY P9F8E7D6C5 684488', 6, { currency: 'USD', place: 'STOCKHOLM' }),
    purchase('2026-03-15', 'SPOTIFY P5A5A5A5A5 684488', 6, { currency: 'USD', place: 'STOCKHOLM' }),
    purchase('2026-02-14', 'LA PARRILLA FELIZ_ SAN', 30000),
    purchase('2026-02-14', 'BAR LUNA_ SAN', 20000),
    refund('2026-03-01', 'DLC*UBER RIDES_ SAN', 2000),
    purchase('2026-03-20', 'MXM CENTRO OCN00PV_ SAN', 40000, { accountId: CARD_B.id }),
    purchase('2026-03-21', 'MXM ROHRMOSER OCN00PV_SAN', 10000, { accountId: CARD_B.id }),
    purchase('2026-02-20', 'CAFE DEL PARQUE', 8, { currency: 'USD', place: 'MEDELLIN' }),
    tx({ date: '2026-03-06', amount: 3000, kind: 'interest', description: 'INTERESES CORRIENTES' }),
  ]
  const bank = [
    bankRow('2026-01-15', 500000, { kind: 'payroll', direction: 'in', description: 'I Quincena' }),
    sinpe('2026-01-16', 5000, 'out', 'Pizza viernes'),
    sinpe('2026-01-20', 5000, 'out', 'Transferencia SINPE'),
    sinpe('2026-02-01', 12000, 'out'),
    sinpe('2026-02-02', 20000, 'in', 'Entradas concierto'),
    sinpe('2026-03-02', 1000, 'out', 'ANA MORA'),
    bankRow('2026-01-17', 100000, { kind: 'transfer', description: 'TEF A : 900000002', counterpartyAccount: '900000002' }),
    bankRow('2026-01-18', 30000, { kind: 'transfer', description: 'TEF A : 123456789', counterpartyAccount: '123456789' }),
    bankRow('2026-02-05', 60000, { kind: 'card-payment', description: 'PAGO 4111********1111' }),
    bankRow('2026-02-06', 20000, { kind: 'cash-withdrawal', description: 'RET. S/TARJETA' }),
    bankRow('2026-02-28', 1000, { kind: 'fee', description: 'COMISION' }),
    bankRow('2026-03-31', 50, { kind: 'interest', direction: 'in', description: 'INTERESES' }),
  ]
  return statementSet([CARD_A, CARD_B, BANK_CRC, BANK_USD], [...card, ...bank])
}

describe('buildWrapped on a full data set', () => {
  const data = buildWrapped(fullYear(), { merchants: AI })

  it('computes coverage, year and first name', () => {
    expect(data.year).toBe(2026)
    expect(data.firstName).toBe('Ana')
    expect(data.crcPerUsd).toBe(500)
    expect(data.coverage).toEqual({ from: '2026-01-05', to: '2026-03-31', months: 3, statements: 4, cards: 2, bankAccounts: 2 })
  })

  it('counts spend as purchases minus refunds plus taxes', () => {
    expect(data.totals.activeDays).toBe(11)
    expect(data.totals.mostInADay).toEqual({ date: '2026-02-14', count: 2 })
    expect(data.totals.purchases).toBe(12)
    expect(data.totals.merchants).toBe(7)
    expect(data.totals.spent).toEqual({ crc: 103000, usd: 57.8, totalCrc: 131900 })
    expect(data.totals.spentPerDayCrc).toBe(1533.72)
    expect(data.totals.averageTicketCrc).toBe(11104.17)
  })

  it('ranks merchants by spend and by visits', () => {
    expect(data.merchants!.bySpend.map((m) => [m.name, m.total.totalCrc])).toEqual([
      ['Más x Menos', 50000],
      ['La Parrilla Feliz', 30000],
      ['Bar Luna', 20000],
      ['Netflix', 15900],
      ['Spotify', 9000],
      ['Cafe del Parque', 4000],
      ['Uber', 3000],
    ])
    expect(data.merchants!.byVisits.map((m) => m.name)).toEqual(['Netflix', 'Spotify', 'Más x Menos', 'La Parrilla Feliz', 'Bar Luna'])
    const netflix = data.merchants!.bySpend[3]
    expect(netflix).toMatchObject({
      key: 'NETFLIX',
      category: 'streaming',
      online: true,
      count: 3,
      first: '2026-01-10',
      last: '2026-03-10',
      biggest: { amount: 10.5, currency: 'USD', date: '2026-03-10' },
      monthsActive: 3,
    })
    expect(netflix.share).toBeCloseTo(15900 / 131900)
  })

  it('groups categories by spend with their top merchant', () => {
    expect(data.categories!.map((c) => [c.id, c.count, c.total.totalCrc, c.topMerchant])).toEqual([
      ['groceries', 2, 50000, 'Más x Menos'],
      ['restaurants', 1, 30000, 'La Parrilla Feliz'],
      ['streaming', 6, 24900, 'Netflix'],
      ['bars', 1, 20000, 'Bar Luna'],
      ['cafes', 1, 4000, 'Cafe del Parque'],
      ['transport', 1, 3000, 'Uber'],
    ])
    expect(data.categories![0].label).toBe('Súper')
    expect(data.categories![0].share).toBeCloseTo(50000 / 131900)
  })

  it('lists every month with its top merchant and category', () => {
    expect(data.months!.list.map((m) => [m.month, m.count, m.spent.totalCrc, m.topMerchant, m.topCategory])).toEqual([
      ['2026-01', 3, 13650, 'Netflix', 'streaming'],
      ['2026-02', 5, 62000, 'La Parrilla Feliz', 'restaurants'],
      ['2026-03', 4, 56250, 'Más x Menos', 'groceries'],
    ])
    for (const month of data.months!.list) {
      expect(month.topMerchants[0]).toBe(month.topMerchant)
      expect(month.topMerchants.length).toBeLessThanOrEqual(3)
    }
    expect(data.months!.peak).toBe('2026-02')
    // January starts on the 5th, so only February and March compete.
    expect(data.months!.quietest).toBe('2026-03')
  })

  it('counts weekdays, weekend share and the payday effect', () => {
    expect(data.weekdays!.list.map((d) => d.count)).toEqual([1, 2, 0, 1, 2, 4, 2])
    expect(data.weekdays!.busiest).toBe(5)
    expect(data.weekdays!.weekendShare).toBe(0.5)
    // Paydays Jan 15–17 average 1 000; the other 83 days average 128 900 / 83.
    expect(data.salary!.paydayMultiplier).toBe(0.64)
    const spend = data.salary!.paydaySpend!
    expect(spend.paydayCrc / spend.otherCrc).toBeCloseTo(data.salary!.paydayMultiplier!, 2)
    // Paydays Jan 15–17: 3 000 over 3 days. Other days: 128 900 over 83.
    expect(spend).toEqual({ paydayCrc: 1000, otherCrc: 1553 })
  })

  it('finds the extremes and streaks', () => {
    expect(data.extremes!.biggest).toEqual({
      merchant: 'Más x Menos',
      category: 'groceries',
      date: '2026-03-20',
      money: { amount: 40000, currency: 'CRC' },
    })
    expect(data.extremes!.smallest).toMatchObject({ merchant: 'Spotify', money: { amount: 6, currency: 'USD' } })
    expect(data.extremes!.busiestDay).toEqual({ date: '2026-02-14', count: 2, spentCrc: 50000 })
    expect(data.extremes!.spendingStreak).toEqual({ days: 2, from: '2026-02-14', to: '2026-02-15' })
    expect(data.extremes!.quietStreak).toEqual({ days: 25, from: '2026-01-16', to: '2026-02-09' })
  })

  it('finds the big night', () => {
    expect(data.bigNight).toEqual({
      date: '2026-02-14',
      spentCrc: 50000,
      stops: [
        { name: 'La Parrilla Feliz', category: 'restaurants', crc: 30000 },
        { name: 'Bar Luna', category: 'bars', crc: 20000 },
      ],
      outings: 1,
      multiple: 1,
    })
  })

  it('detects subscriptions billed at a steady price', () => {
    expect(data.subscriptions).toEqual({
      list: [
        { merchant: 'Netflix', category: 'streaming', typical: { amount: 10, currency: 'USD' }, months: 3, total: { crc: 0, usd: 31.8, totalCrc: 15900 } },
        { merchant: 'Spotify', category: 'streaming', typical: { amount: 6, currency: 'USD' }, months: 3, total: { crc: 0, usd: 18, totalCrc: 9000 } },
      ],
      total: { crc: 0, usd: 49.8, totalCrc: 24900 },
      monthlyCrc: 8000,
    })
  })

  it('ignores a place abroad with a single purchase', () => {
    // One charge in Medellín is more likely an online merchant read as in-person than a trip.
    expect(data.travel).toBeNull()
    expect(data.months!.list.every((m) => m.abroad === null)).toBe(true)
  })

  it('splits spend by card', () => {
    expect(data.cards).toEqual([
      {
        accountId: CARD_A.id,
        label: CARD_A.label,
        bank: 'bac',
        kind: 'credit',
        brand: 'VISA',
        loyaltyPlan: 'CASH BACK',
        count: 10,
        total: { crc: 53000, usd: 57.8, totalCrc: 81900 },
        share: 81900 / 131900,
        topMerchant: 'La Parrilla Feliz',
      },
      {
        accountId: CARD_B.id,
        label: CARD_B.label,
        bank: 'bac',
        kind: 'credit',
        brand: 'MASTERCARD',
        count: 2,
        total: { crc: 50000, usd: 0, totalCrc: 50000 },
        share: 50000 / 131900,
        topMerchant: 'Más x Menos',
      },
    ])
  })

  it('asks a quiz whose answer is the top category, the same way every time', () => {
    const quiz = data.quiz!
    expect(quiz.options).toHaveLength(3)
    expect(quiz.options[quiz.correctIndex].label).toBe('Súper')
    expect(quiz.options[quiz.correctIndex].detail).toBe('₡50\u00a0mil · 38%')
    const others = quiz.options.filter((_, i) => i !== quiz.correctIndex).map((o) => o.label)
    for (const label of others) expect(['Restaurantes', 'Streaming y apps', 'Bares y fiesta', 'Transporte']).toContain(label)
    expect(new Set(others).size).toBe(2)
    expect(buildWrapped(fullYear(), { merchants: AI }).quiz).toEqual(quiz)
  })

  it('summarises SINPE Móvil with memorable memos only', () => {
    expect(data.sinpe).toEqual({
      sent: { count: 4, totalCrc: 23000 },
      received: { count: 1, totalCrc: 20000 },
      favouriteAmount: { amount: 5000, count: 2 },
      biggest: { amount: 20000, direction: 'in', date: '2026-02-02', detail: 'Entradas concierto' },
      memos: [
        { detail: 'Entradas concierto', amount: 20000, direction: 'in', date: '2026-02-02' },
        { detail: 'Pizza viernes', amount: 5000, direction: 'out', date: '2026-01-16' },
      ],
      // `Transferencia SINPE` is the bank's default, so it counts as no description.
      blankShare: 0.4,
      cashWithdrawals: 1,
    })
  })

  it('sums interest, fees and interest earned', () => {
    expect(data.bankCosts).toEqual({
      interest: { crc: 3000, usd: 0, totalCrc: 3000 },
      fees: { crc: 1000, usd: 0, totalCrc: 1000 },
      // A fee without a concept from the parser counts as other.
      feeLines: [{ concept: 'other', count: 1, total: { crc: 1000, usd: 0, totalCrc: 1000 } }],
      interestEarned: { crc: 50, usd: 0, totalCrc: 50 },
    })
  })

  it('picks the persona with the strongest signal and quotes the user’s numbers', () => {
    expect(data.persona.title).toBe('Modo suscripción')
    expect(data.persona.reason).toContain('6 cobros')
    expect(data.narrative).toBeNull()
  })
})

describe('buildWrapped edge cases', () => {
  it('cards only: no bank sections, no card split with one card', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A],
        [
          purchase('2026-05-02', 'DLC*UBER EATS_ SAN', 8000),
          purchase('2026-05-03', 'DLC*UBER EATS_ SAN', 9000),
          purchase('2026-05-04', 'DLC*UBER EATS_ SAN', 7000),
          purchase('2026-06-04', 'AUTO MERCADO ESCAZU', 20000),
        ],
      ),
    )
    expect(data.sinpe).toBeNull()
    expect(data.people).toBeNull()
    expect(data.salary).toBeNull()
    expect(data.deductions).toBeNull()
    expect(data.bankCosts).toBeNull()
    expect(data.cards).toBeNull()
    expect(data.categories!.map((c) => c.id)).toEqual(['delivery', 'groceries'])
    expect(data.quiz).toBeNull()
    expect(data.persona.title).toBe('Team delivery')
    expect(data.persona.reason).toBe('El 55% de tu gasto fue delivery: 3 pedidos.')
  })

  it('bank only: every card section is null', () => {
    const data = buildWrapped(
      statementSet(
        [BANK_CRC],
        [
          bankRow('2026-04-15', 400000, { kind: 'payroll', direction: 'in', description: 'II Quincena' }),
          sinpe('2026-04-16', 3000, 'out', 'Almuerzo'),
          sinpe('2026-04-20', 7000, 'out'),
        ],
      ),
    )
    for (const section of ['merchants', 'categories', 'months', 'weekdays', 'extremes', 'bigNight', 'subscriptions', 'travel', 'cards', 'quiz'] as const) {
      expect(data[section]).toBeNull()
    }
    expect(data.totals).toMatchObject({ purchases: 0, merchants: 0, spent: { crc: 0, usd: 0, totalCrc: 0 }, averageTicketCrc: 0, activeDays: 0, mostInADay: null })
    expect(data.sinpe!.sent).toEqual({ count: 2, totalCrc: 10000 })
    expect(data.salary!.paydays).toBe(1)
    expect(data.salary!.paydayMultiplier).toBeNull()
    expect(data.salary!.paydaySpend).toBeNull()
    // Two SINPE sends are too few to make anyone a SINPE person.
    expect(data.persona).toEqual({ title: 'Cuentas claras', reason: 'Revisamos 1 estado de cuenta de tu año.' })
  })

  it('a single statement in one month', () => {
    const data = buildWrapped(
      statementSet([CARD_A], [purchase('2026-08-03', 'LIBRERIA LUNA_ SAN', 12000), purchase('2026-08-09', 'LIBRERIA LUNA_ SAN', 3000)], null),
    )
    expect(data.coverage).toMatchObject({ from: '2026-08-03', to: '2026-08-09', months: 1, statements: 1, cards: 1, bankAccounts: 0 })
    expect(data.firstName).toBeNull()
    expect(data.months!.list).toHaveLength(1)
    expect(data.months!.peak).toBe('2026-08')
    expect(data.months!.quietest).toBe('2026-08')
    expect(data.subscriptions).toBeNull()
    expect(data.bigNight).toBeNull()
    expect(data.travel).toBeNull()
    expect(data.merchants!.bySpend[0]).toMatchObject({ name: 'Libreria Luna', category: 'other', count: 2 })
    expect(data.totals.spentPerDayCrc).toBe(2142.86)
    expect(data.persona).toEqual({ title: 'De todo un poco', reason: 'Hiciste 2 compras en 1 comercio.' })
  })

  it('USD-only spending converts at the given rate', () => {
    const transactions = [
      purchase('2026-09-01', 'NETFLIX.COM', 15, { currency: 'USD', place: 'LOS GATOS' }),
      purchase('2026-09-02', 'TARGET 012345 0910', 40, { currency: 'USD', place: 'NEW YORK' }),
    ]
    const atDefault = buildWrapped(statementSet([CARD_A], transactions))
    expect(atDefault.totals.spent).toEqual({ crc: 0, usd: 55, totalCrc: 27500 })
    const atRate = buildWrapped(statementSet([CARD_A], transactions), { crcPerUsd: 520 })
    expect(atRate.crcPerUsd).toBe(520)
    expect(atRate.totals.spent).toEqual({ crc: 0, usd: 55, totalCrc: 28600 })
    expect(atRate.totals.averageTicketCrc).toBe(14300)
    // A single purchase abroad does not make a trip.
    expect(atRate.travel).toBeNull()
  })

  it('describes only the calendar year with the most transactions', () => {
    const loaded = statementSet(
      [CARD_A, CARD_B],
      [
        purchase('2025-12-20', 'TIENDA UNO_ SAN', 5000, { accountId: CARD_B.id }),
        purchase('2026-01-03', 'TIENDA UNO_ SAN', 1000),
        purchase('2026-01-04', 'TIENDA DOS_ SAN', 2000),
      ],
    )
    const data = buildWrapped(loaded)
    expect(data.year).toBe(2026)
    expect(data.coverage).toEqual({ from: '2026-01-03', to: '2026-01-04', months: 1, statements: 2, cards: 2, bankAccounts: 0 })
    expect(data.months!.list.map((m) => m.month)).toEqual(['2026-01'])
    expect(data.totals).toMatchObject({ purchases: 2, activeDays: 2, mostInADay: { date: '2026-01-03', count: 1 }, spent: { crc: 3000, usd: 0, totalCrc: 3000 } })
    expect(data.cards).toBeNull()
  })

  it('a list of transactions counts once, whatever the months it covers', () => {
    const loaded = statementSet([CARD_A], [purchase('2026-01-03', 'TIENDA UNO_ SAN', 1000), purchase('2026-02-04', 'TIENDA DOS_ SAN', 2000)])
    const [list] = loaded.statements
    const months = ['2026-01-31', '2026-02-28'].map((statementDate) => ({
      ...list,
      source: 'table' as const,
      fileName: 'lista.csv',
      statementDate,
      transactions: list.transactions.filter((row) => row.date.slice(0, 7) === statementDate.slice(0, 7)),
    }))
    expect(buildWrapped({ ...loaded, statements: months }).coverage).toMatchObject({ months: 2, statements: 1 })
  })
})

describe('peak and quietest months', () => {
  const rows = [
    purchase('2026-01-01', 'TIENDA UNO_ SAN', 50000),
    purchase('2026-02-10', 'TIENDA UNO_ SAN', 30000),
    purchase('2026-03-10', 'TIENDA UNO_ SAN', 40000),
    // The statement cut on the 6th: April is barely covered.
    purchase('2026-04-06', 'TIENDA UNO_ SAN', 1000),
  ]

  it('ignores months the coverage only partly reaches', () => {
    const months = buildWrapped(statementSet([CARD_A], rows)).months!
    expect(months.list.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04'])
    expect(months.peak).toBe('2026-01')
    expect(months.quietest).toBe('2026-02')
  })

  it('falls back to every month with purchases when fewer than two are whole', () => {
    const months = buildWrapped(statementSet([CARD_A], [rows[1], rows[3]])).months!
    expect(months.peak).toBe('2026-02')
    expect(months.quietest).toBe('2026-04')
  })
})

describe('travel per purchase', () => {
  it('places each in-person purchase by its own Lugar, not the merchant’s usual one', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A],
        [
          purchase('2026-05-01', 'DLC*UBER RIDES_ SAN', 4000),
          purchase('2026-05-02', 'DLC*UBER RIDES_ SAN', 3000),
          purchase('2026-06-10', 'UBR FLEX MEXICO_ Mex', 9, { currency: 'USD', place: 'ico_ MEX' }),
          purchase('2026-06-11', 'UBR FLEX MEXICO_ Mex', 7, { currency: 'USD', place: 'ico_ MEX' }),
          purchase('2026-06-12', 'UBR FLEX MEXICO_ Mex', 4, { currency: 'USD', place: 'ico_ MEX' }),
          // Billed by Uber's Dutch entity: says nothing about where the rider was.
          purchase('2026-06-12', 'UBER *TRIP HELP.UBER.CVor', 5, { currency: 'USD', place: 'den_ NLD' }),
          purchase('2026-06-13', 'UBER *CASH_ 800', 2000, { place: '5550100_ NLD' }),
          purchase('2026-07-01', 'TIENDA DEL PUERTO_ MAD', 20, { currency: 'USD', place: 'RID _ESP' }),
        ],
      ),
    )
    expect(data.travel).toEqual({
      places: [{ city: 'Ciudad de México', country: 'MX', count: 3, total: { crc: 0, usd: 20, totalCrc: 10000 }, first: '2026-06-10' }],
      countries: 1,
    })
    expect(data.months!.list.map((m) => [m.month, m.abroad])).toEqual([
      ['2026-05', null],
      ['2026-06', { city: 'Ciudad de México', country: 'MX' }],
      ['2026-07', null],
    ])
    expect(data.merchants!.bySpend.find((m) => m.key === 'UBER')!.count).toBe(7)
  })

  const abroad = (date: string, name: string, place: string) => purchase(date, name, 10, { currency: 'USD', place })

  it('lists one city once, whatever stub of its name each purchase prints', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A],
        [
          abroad('2026-09-01', 'CAFE DEL PARQUE NORTE', 'CIUDAD DE'),
          abroad('2026-09-01', 'LIBRERIA LA ESQUINA_ CIU', 'DAD DE'),
          abroad('2026-09-02', 'TAQUERIA EL FAROLITO', 'MEXICO'),
          abroad('2026-09-02', 'PANADERIA LA ESPIGA', 'Ciudad De Mex'),
          abroad('2026-09-03', 'MUSEO DEL BARRIO', 'CDMX'),
          abroad('2026-09-03', 'FONDA LA TIA', 'MIGUEL HIDALG'),
          // The country and nothing else: it joins the city of that trip.
          abroad('2026-09-04', 'TIENDA DE LA ESQUINA 12_ MEX', 'XYZ_ MEX'),
        ],
      ),
    )
    expect(data.travel!.places.map((place) => [place.city, place.country, place.count])).toEqual([['Ciudad de México', 'MX', 7]])
  })

  it('reads a city whose first letters stayed in the description column', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A],
        [
          abroad('2026-05-05', 'ZAPATERIA GRAN VIA_ MAD', 'RID _ESP'),
          abroad('2026-05-06', 'BAR LA TERRAZA MAD', 'RID_ ESP'),
          abroad('2026-05-07', 'HORNO DEL PUERTO BAR', 'CELONA _ESP'),
          abroad('2026-05-07', 'CAFETERIA DEL MAR BAR', 'CELONA _ESP'),
        ],
      ),
    )
    expect(data.travel!.places.map((place) => [place.city, place.count])).toEqual([
      ['Madrid', 2],
      ['Barcelona', 2],
    ])
  })

  it('does not call a billing address abroad a trip', () => {
    const home = (date: string) => purchase(date, 'SODA LA ESQUINA_ SAN JOSE_ CRI', 3000, { place: 'SAN JOSE_ CRI' })
    const data = buildWrapped(
      statementSet(
        [CARD_A],
        [
          // Two merchants on three days, each of them a day the card was also used in person at home.
          home('2026-07-23'),
          abroad('2026-07-23', 'BOLETERIA EL TELON', 'TORONTO'),
          home('2026-08-02'),
          abroad('2026-08-02', 'ENTRADAS LA CARPA', 'TORONTO'),
          home('2026-08-20'),
          abroad('2026-08-20', 'BOLETERIA EL TELON', 'TORONTO'),
          // One merchant, one day.
          abroad('2026-10-01', 'KIOSCO DEL ANDEN', 'LONDON'),
          abroad('2026-10-01', 'KIOSCO DEL ANDEN', 'LONDON'),
        ],
      ),
    )
    expect(data.travel).toBeNull()
  })
})

describe('subscription detection', () => {
  it('rejects a fixed fare charged several times a month', () => {
    const months = ['2026-02', '2026-03', '2026-04']
    const rows = months.flatMap((month) => [
      purchase(`${month}-05`, 'NETFLIX.COM', 10, { currency: 'USD', place: 'LOS GATOS' }),
      purchase(`${month}-07`, 'SPOTIFY P1A2B3C4D5 684488', 6, { currency: 'USD', place: 'STOCKHOLM' }),
      ...[8, 9, 15, 22].map((day) => purchase(`${month}-${day < 10 ? `0${day}` : day}`, 'TRANSPORTES RUTA CINCO_ SAN', 800)),
    ])
    const data = buildWrapped(statementSet([CARD_A], rows))
    expect(data.subscriptions!.list.map((s) => s.merchant)).toEqual(['Netflix', 'Spotify'])
  })

  it('tolerates one month with a second charge out of five', () => {
    const rows = ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06'].flatMap((month) => [
      purchase(`${month}-05`, 'NETFLIX.COM', 10, { currency: 'USD', place: 'LOS GATOS' }),
      purchase(`${month}-07`, 'GIMNASIO NORTE_ SAN', 25000),
    ])
    rows.push(purchase('2026-04-20', 'GIMNASIO NORTE_ SAN', 25000))
    const data = buildWrapped(statementSet([CARD_A], rows))
    expect(data.subscriptions!.list.map((s) => [s.merchant, s.months])).toEqual([
      ['Gimnasio Norte', 5],
      ['Netflix', 5],
    ])
  })
})

describe('dollar conversion', () => {
  const rows = [
    purchase('2026-03-02', 'NETFLIX.COM', 10, { currency: 'USD', place: 'LOS GATOS' }),
    // A Saturday: no rate that day, so Friday's applies.
    purchase('2026-03-07', 'SPOTIFY P1A2B3C4D5 684488', 30, { currency: 'USD', place: 'STOCKHOLM' }),
    purchase('2026-03-09', 'TIENDA UNO_ SAN', 1000),
    bankRow('2026-03-09', 100, { accountId: BANK_USD.id, currency: 'USD', kind: 'fee', description: 'COMISION' }),
  ]
  const rates = { '2026-03-02': 510, '2026-03-06': 520, '2026-03-09': 530 }

  it('converts each dollar amount at the BCCR rate of its own day', () => {
    const data = buildWrapped(statementSet([CARD_A, BANK_USD], rows), { rates })
    expect(data.fx).toBe('bccr')
    // 10 × 510 + 30 × 520 = 20 700 for 40 dollars.
    expect(data.crcPerUsd).toBe(517.5)
    expect(data.totals.spent).toEqual({ crc: 1000, usd: 40, totalCrc: 21700 })
    expect(data.bankCosts!.fees).toEqual({ crc: 0, usd: 100, totalCrc: 53000 })
  })

  it('falls back to the fixed rate for days no rate covers', () => {
    const data = buildWrapped(statementSet([CARD_A, BANK_USD], rows), { rates: { '2026-03-05': 520 } })
    expect(data.fx).toBe('fixed')
    expect(data.crcPerUsd).toBe(500)
    // 10 × 500 (no rate on or before March 2) + 30 × 520.
    expect(data.totals.spent.totalCrc).toBe(1000 + 5000 + 15600)
  })

  it('uses the fixed rate without rates', () => {
    const data = buildWrapped(statementSet([CARD_A, BANK_USD], rows), { crcPerUsd: 505 })
    expect(data).toMatchObject({ fx: 'fixed', crcPerUsd: 505 })
    expect(data.totals.spent.totalCrc).toBe(1000 + 40 * 505)
  })
})


describe('big night', () => {
  const rows = [
    purchase('2026-04-03', 'LA PARRILLA FELIZ_ SAN', 8000),
    purchase('2026-04-10', 'BAR LUNA_ SAN', 10000),
    purchase('2026-04-17', 'LA PARRILLA FELIZ_ SAN', 12000),
    // Dinner, two rounds at the bar, and a groceries stop that is not part of the outing.
    purchase('2026-05-02', 'LA PARRILLA FELIZ_ SAN', 25000),
    purchase('2026-05-02', 'BAR LUNA_ SAN', 9000),
    purchase('2026-05-02', 'MXM CENTRO OCN00PV_ SAN', 7000),
    purchase('2026-05-02', 'BAR LUNA_ SAN', 6000),
  ]
  const build = (extra: typeof rows = []) => buildWrapped(statementSet([CARD_A], [...rows, ...extra]), { merchants: AI })

  it('lists one stop per merchant in statement order and compares the night with a usual outing', () => {
    expect(build().bigNight).toEqual({
      date: '2026-05-02',
      spentCrc: 40000,
      stops: [
        { name: 'La Parrilla Feliz', category: 'restaurants', crc: 25000 },
        { name: 'Bar Luna', category: 'bars', crc: 15000 },
      ],
      outings: 4,
      // Outing spends 8 000, 10 000, 12 000, 40 000: median 11 000.
      multiple: 3.64,
    })
  })

  it('is the most expensive outing of the year even with a single stop', () => {
    const data = build([purchase('2026-04-24', 'LA PARRILLA FELIZ_ SAN', 60000)])
    expect(data.bigNight).toEqual({
      date: '2026-04-24',
      spentCrc: 60000,
      stops: [{ name: 'La Parrilla Feliz', category: 'restaurants', crc: 60000 }],
      outings: 5,
      // Outing spends 8 000, 10 000, 12 000, 40 000, 60 000: median 12 000.
      multiple: 5,
    })
    expect(buildDigest(data).bigNight).toEqual({ places: ['La Parrilla Feliz'], multiple: 5 })
  })

  it('reaches the digest as the stop names and the multiple of a usual outing', () => {
    expect(buildDigest(build()).bigNight).toEqual({ places: ['La Parrilla Feliz', 'Bar Luna'], multiple: 3.6 })
  })

  it('is null only without a restaurant or bar purchase', () => {
    expect(buildWrapped(statementSet([CARD_A], [purchase('2026-04-03', 'MXM CENTRO OCN00PV_ SAN', 7000)])).bigNight).toBeNull()
  })
})

describe('totals', () => {
  it('counts purchase days and the busiest one, earliest on a tie', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A, BANK_CRC],
        [
          purchase('2026-02-01', 'TIENDA UNO_ SAN', 1000),
          purchase('2026-02-01', 'TIENDA DOS_ SAN', 1000),
          purchase('2026-03-01', 'TIENDA UNO_ SAN', 1000),
          purchase('2026-03-01', 'TIENDA DOS_ SAN', 1000),
          refund('2026-03-02', 'TIENDA UNO_ SAN', 1000),
          sinpe('2026-03-03', 5000, 'out', 'Pan'),
        ],
      ),
    )
    expect(data.totals).toMatchObject({ purchases: 4, activeDays: 2, mostInADay: { date: '2026-02-01', count: 2 } })
  })

  it('falls back to a persona that quotes the statements read', () => {
    const data = buildWrapped(statementSet([BANK_CRC], [bankRow('2026-04-15', 400000, { kind: 'interest', direction: 'in', description: 'INTERESES' })]))
    expect(data.persona).toEqual({ title: 'Cuentas claras', reason: 'Revisamos 1 estado de cuenta de tu año.' })
  })
})

describe('built-in persona copy', () => {
  const persona = (rows: Parameters<typeof statementSet>[1]) => buildWrapped(statementSet([CARD_A], rows), { merchants: AI }).persona

  it('agrees in number at one', () => {
    expect(persona([purchase('2026-02-14', 'LA PARRILLA FELIZ_ SAN', 30000), purchase('2026-02-15', 'LA PARRILLA FELIZ_ SAN', 30000), purchase('2026-02-16', 'LA PARRILLA FELIZ_ SAN', 30000)]).reason).toBe(
      'Comiste afuera 3 veces y eso fue el 100% de tu gasto.',
    )
    expect(persona([purchase('2026-02-14', 'LIBRERIA LUNA_ SAN', 1000)])).toEqual({ title: 'De todo un poco', reason: 'Hiciste 1 compra en 1 comercio.' })
  })

  it('does not call one or two purchases a habit', () => {
    const two = [purchase('2026-02-14', 'BAR LUNA_ SAN', 20000), purchase('2026-02-15', 'BAR LUNA_ SAN', 20000)]
    expect(persona(two)).toEqual({ title: 'Sabés lo que te gusta', reason: 'Lo que más pesó fue bares y fiesta: el 100% de tu gasto.' })
  })

  it('calls spending balanced only when no category passes 30 %', () => {
    const rows = ['TIENDA UNO_ SAN', 'TIENDA DOS_ SAN', 'TIENDA TRES_ SAN', 'TIENDA CUATRO_ SAN'].map((d, i) => purchase(`2026-02-1${i}`, d, 1000))
    const ai: MerchantInfo[] = ['TIENDA UNO', 'TIENDA DOS', 'TIENDA TRES', 'TIENDA CUATRO'].map((key, i) => ({
      key,
      name: key,
      category: (['home', 'health', 'pets', 'education'] as const)[i],
      online: false,
      country: 'CR',
      city: null,
    }))
    expect(buildWrapped(statementSet([CARD_A], rows), { merchants: ai }).persona.title).toBe('Equilibrio total')
  })

  it('labels the shopping category Tiendas', () => {
    expect(CATEGORY_LABELS.shopping).toBe('Tiendas')
  })
})

describe('trips abroad', () => {
  const abroad = (date: string, name: string, place: string, amount = 10) => purchase(date, name, amount, { currency: 'USD', place })
  const spain = [
    abroad('2026-05-05', 'MUSEO DEL PRADO_ MAD', 'RID _ESP'),
    abroad('2026-05-06', 'TABERNA LA BOLA_ MAD', 'RID _ESP'),
    // A day trip to a nearby city inside the trip.
    abroad('2026-05-07', 'MESON CANDIDO_ SEG', 'OVIA _ESP'),
    abroad('2026-05-08', 'LIBRERIA SAN GINES_ MAD', 'RID _ESP'),
  ]

  it('keeps a real trip whole, with its one-day side stop', () => {
    const data = buildWrapped(statementSet([CARD_A], spain))
    expect(data.travel!.places.map((p) => [p.city, p.country, p.count])).toEqual([
      ['Madrid', 'ES', 3],
      ['Segovia', 'ES', 1],
    ])
    expect(data.travel!.countries).toBe(1)
  })

  it('does not call an isolated pair of foreign charges a trip, nor count its country', () => {
    const pair = [abroad('2026-07-23', 'SERVICIO DIGITAL UNO', 'NEW YORK'), abroad('2026-07-24', 'SERVICIO DIGITAL UNO', 'NEW YORK')]
    const data = buildWrapped(statementSet([CARD_A], [...spain, ...pair]))
    expect(data.travel!.places.map((p) => p.country)).toEqual(['ES', 'ES'])
    expect(data.travel!.countries).toBe(1)
    expect(data.months!.list.find((m) => m.month === '2026-07')!.abroad).toBeNull()
    // Two charges on one day, the case of a card-not-present billing address.
    const sameDay = [abroad('2026-07-23', 'TIENDA UNO', 'NEW YORK'), abroad('2026-07-23', 'TIENDA DOS', 'NEW YORK'), abroad('2026-07-23', 'TIENDA TRES', 'NEW YORK')]
    expect(buildWrapped(statementSet([CARD_A], sameDay)).travel).toBeNull()
  })

  it('adds no place for an online merchant inside a trip’s dates and country', () => {
    const online = abroad('2026-05-06', 'SUSCRIPCION DIGITAL DOS', 'BARCELONA')
    const ai: MerchantInfo[] = [{ key: 'SUSCRIPCION DIGITAL DOS', name: 'Suscripción Digital', category: 'software', online: true, country: null, city: null }]
    const data = buildWrapped(statementSet([CARD_A], [...spain, online]), { merchants: ai })
    expect(data.travel!.places.map((p) => p.city)).toEqual(['Madrid', 'Segovia'])
  })

  it('lets enrichment neither move a domestic purchase abroad nor create a foreign country', () => {
    const local = [
      purchase('2026-07-23', 'TIENDA DE MASCOTAS PATITAS_ SAN', 3000),
      purchase('2026-07-24', 'TIENDA DE MASCOTAS PATITAS_ SAN', 3000),
      purchase('2026-07-25', 'TIENDA DE MASCOTAS PATITAS_ SAN', 3000),
      // A billing town the gazetteer does not know: the `Lugar` names no country.
      abroad('2026-08-01', 'AGENTE REGISTRADO', 'REHOBOTH'),
      abroad('2026-08-02', 'AGENTE REGISTRADO', 'REHOBOTH'),
      abroad('2026-08-03', 'AGENTE REGISTRADO', 'REHOBOTH'),
    ]
    const ai: MerchantInfo[] = [
      { key: 'TIENDA DE MASCOTAS PATITAS', name: 'Patitas', category: 'pets', online: false, country: 'US', city: 'Rehoboth' },
      { key: 'AGENTE REGISTRADO', name: 'Agente', category: 'other', online: false, country: 'US', city: 'Rehoboth' },
    ]
    expect(buildWrapped(statementSet([CARD_A], local), { merchants: ai }).travel).toBeNull()
    expect(buildWrapped(statementSet([CARD_A], local)).travel).toBeNull()
  })

  const mexico = [
    abroad('2026-10-01', 'TAQUERIA EL FAROLITO', 'CIUDAD DE'),
    abroad('2026-10-02', 'CAFE DE LA SELVA', 'CUAUHTEMOC'),
    abroad('2026-10-03', 'MUSEO DEL BARRIO', 'CDMX'),
  ]
  const cutStop = abroad('2026-10-02', 'HOTEL DEL VALLE_ ZAC', 'ATLAN _MEX')
  const hotel = (city: string, country = 'MX'): MerchantInfo[] => [{ key: 'HOTEL DEL VALLE', name: 'Hotel del Valle', category: 'travel', online: false, country, city }]
  const places = (rows: Transaction[], merchants?: MerchantInfo[]) =>
    buildWrapped(statementSet([CARD_A], rows), merchants ? { merchants } : {}).travel!.places.map((p) => [p.city, p.country, p.count])

  it('lists a side stop the AI completed only when the gazetteer knows the city', () => {
    // `GUADALAJARA` cut to `DALAJARA`: the gazetteer recognises it from the statement alone.
    expect(places([...mexico, abroad('2026-10-02', 'POSADA DEL REY_ GUA', 'DALAJARA _MEX')])).toEqual([
      ['Ciudad de México', 'MX', 3],
      ['Guadalajara', 'MX', 1],
    ])
    // A completed name the gazetteer knows is listed.
    expect(places([...mexico, cutStop], hotel('Guadalajara'))).toEqual([
      ['Ciudad de México', 'MX', 3],
      ['Guadalajara', 'MX', 1],
    ])
  })

  it('folds an unknown completed city into the country’s busiest city', () => {
    expect(places([...mexico, cutStop], hotel('Zacatlán de las Manzanas'))).toEqual([['Ciudad de México', 'MX', 4]])
  })

  it('never lets the AI’s country move a purchase', () => {
    expect(places([...mexico, cutStop], hotel('Buenos Aires', 'AR'))).toEqual([['Ciudad de México', 'MX', 4]])
  })
})
