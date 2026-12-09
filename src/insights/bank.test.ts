import { describe, expect, it, vi } from 'vitest'
import { buildDigest } from './digest'
import { holderMatcher, paydaysPerMonth, payPeriod } from './bank'
import { BANK_CRC, BANK_USD, bankRow, sinpe, statementSet, tx } from './testing'
import { buildWrapped } from './wrapped'

// A flat 10 % Caja and 5 % renta on a gross of net / 0.85, so the arithmetic around it is checkable.
vi.mock('../payroll', () => ({
  estimateFromNet: (netCrc: number, year: number) => {
    if (year < 2020) return null
    const grossCrc = netCrc / 0.85
    return { grossCrc, cajaCrc: grossCrc * 0.1, rentaCrc: grossCrc * 0.05, employerCrc: grossCrc * 0.26 }
  },
}))

const accounts = [BANK_CRC, BANK_USD]
/**
 * An incoming transfer as the parser delivers it: the counterparty already
 * read from whatever the bank printed, so the description says nothing here.
 */
const incoming = (date: string, amount: number, name: string | null, organisation = false, extra: Parameters<typeof bankRow>[2] = {}) =>
  bankRow(date, amount, {
    kind: 'transfer',
    direction: 'in',
    description: 'TRANSFERENCIA RECIBIDA',
    ...(name ? { counterparty: { name, organisation } } : {}),
    ...extra,
  })
const outgoing = (date: string, amount: number, account: string) =>
  bankRow(date, amount, { kind: 'transfer', description: `TEF A : ${account}`, counterpartyAccount: account })

describe('people', () => {
  const rows = [
    incoming('2026-02-01', 50000, 'CARLOS RAMIREZ VEGA'),
    incoming('2026-02-15', 30000, 'CARLOS RAMIREZ VE'),
    incoming('2026-03-01', 120000, 'EMPRESA EJEMPLO SOCIEDAD', true),
    incoming('2026-03-02', 10000, 'LUCIA FONSECA'),
    incoming('2026-03-03', 5000, 'COOPERATIVA DEMO R L', true),
    // The holder's own money from other banks, in either order and cut short.
    incoming('2026-03-04', 400000, 'ANA MORA SO'),
    incoming('2026-03-05', 300000, 'MORA SOLIS ANA'),
    // An account number, not a name.
    incoming('2026-03-06', 90000, null, false, { counterpartyAccount: '912345678' }),
    outgoing('2026-04-01', 70000, '555018191'),
    outgoing('2026-04-15', 70000, '555018191'),
    outgoing('2026-04-20', 20000, '444007700'),
    // Between loaded accounts.
    outgoing('2026-04-21', 500000, '900000002'),
    sinpe('2026-05-10', 4000, 'in', 'Asado'),
    sinpe('2026-05-10', 4000, 'in', 'Lo del asado'),
    sinpe('2026-05-10', 4500, 'in'),
    sinpe('2026-05-11', 9000, 'in', 'Otra cosa'),
  ]
  const people = buildWrapped(statementSet(accounts, rows)).people!

  it('names the senders, most money first, merging cut variants and leaving out the holder', () => {
    // The company and the cooperative are organisations, not people.
    expect(people.senders).toEqual([
      { name: 'Carlos Ramirez Vega', count: 2, total: { crc: 80000, usd: 0, totalCrc: 80000 } },
      { name: 'Lucia Fonseca', count: 1, total: { crc: 10000, usd: 0, totalCrc: 10000 } },
    ])
  })

  it('finds the day the holder collected from a group', () => {
    expect(people.collection).toEqual({ date: '2026-05-10', count: 3, totalCrc: 12500, memos: ['Asado', 'Lo del asado'] })
  })

  it('is null without a named sender and without a collection day', () => {
    const none = [outgoing('2026-04-01', 1000, '555018191'), sinpe('2026-05-10', 4000, 'in', 'Asado'), sinpe('2026-05-10', 1, 'in')]
    expect(buildWrapped(statementSet(accounts, none)).people).toBeNull()
    const collectionOnly = buildWrapped(statementSet(accounts, [...none, sinpe('2026-05-10', 2, 'in')])).people!
    expect(collectionOnly).toEqual({ senders: [], collection: { date: '2026-05-10', count: 3, totalCrc: 4003, memos: [] } })
  })

  it('never lets a sender name into the digest', () => {
    const data = buildWrapped(statementSet(accounts, [...rows, sinpe('2026-06-01', 1000, 'out', 'Comida-60000000')]))
    const json = JSON.stringify(buildDigest(data))
    expect(data.people!.senders.length).toBeGreaterThan(0)
    for (const sender of data.people!.senders) {
      expect(json).not.toContain(sender.name)
      for (const word of sender.name.split(' ').filter((w) => w.length > 3)) expect(json.toLowerCase()).not.toContain(word.toLowerCase())
    }
    expect(buildDigest(data).sinpe!.memos).toContain('Comida')
    expect(json).not.toMatch(/\d{6,}/)
  })
})

describe('organisations', () => {
  it('leaves organisations out of the senders and out of the collection day', () => {
    const data = buildWrapped(
      statementSet(accounts, [
        incoming('2026-02-01', 900000, 'REMESAS MUNDO EUROPE', true),
        incoming('2026-02-02', 50000, 'MARCOS ANTONIO ROJAS'),
        incoming('2026-02-03', 30000, 'MARCOS ANTONIO ROJAS'),
        sinpe('2026-03-01', 5000, 'in', 'Pago planilla Empresa Demo S.A.'),
        sinpe('2026-03-01', 5000, 'in', 'Pago planilla Empresa Demo S.A.'),
        sinpe('2026-03-01', 3000, 'in', 'Pizza'),
        sinpe('2026-03-01', 3000, 'in', 'Pizza viernes'),
      ]),
    )
    expect(data.people!.senders).toEqual([{ name: 'Marcos Antonio Rojas', count: 2, total: { crc: 80000, usd: 0, totalCrc: 80000 } }])
    // Two friends' SINPE on that day are below the three a collection needs once the company is out.
    expect(data.people!.collection).toBeNull()
  })

  it('reads the parser’s counterparty, never the description', () => {
    const named = bankRow('2026-02-02', 50000, { kind: 'transfer', direction: 'in', description: 'TEF DE:ALGUIEN QUE NO ES', counterparty: { name: 'LAURA VEGA RUA', organisation: false } })
    const unnamed = bankRow('2026-02-03', 50000, { kind: 'transfer', direction: 'in', description: 'TEF DE:NOMBRE SOLO EN TEXTO' })
    expect(buildWrapped(statementSet(accounts, [named, unnamed])).people!.senders.map((s) => s.name)).toEqual(['Laura Vega Rua'])
  })
})

describe('collection day memos', () => {
  it('shows only memos people wrote, and none when fewer than two remain', () => {
    const day = (memos: (string | undefined)[]) =>
      buildWrapped(statementSet(accounts, memos.map((memo) => sinpe('2026-05-10', 4000, 'in', memo)), 'ANA MORA SOLIS')).people!.collection!
    expect(day(['Asado', 'Transferencia SINP', 'Lo del asado', 'Ana Mora']).memos).toEqual(['Asado', 'Lo del asado'])
    const bare = day(['Transferencia SIN', 'Sin descripción', 'SINPE MOVIL', 'Asado'])
    expect(bare).toEqual({ date: '2026-05-10', count: 4, totalCrc: 16000, memos: [] })
  })
})

describe('holderMatcher', () => {
  const isHolder = holderMatcher(statementSet(accounts, [], 'MARIA JOSE SOLIS ROJAS'))
  it('matches the holder in any order with a cut tail, and nobody else', () => {
    expect(isHolder('MARIA_JOSE_SOLIS_RO')).toBe(true)
    expect(isHolder('SOLIS ROJAS MARIA')).toBe(true)
    expect(isHolder('María Solís')).toBe(true)
    expect(isHolder('CARLOS SOLIS ROJAS')).toBe(false)
    expect(isHolder('MARIA')).toBe(false)
    expect(isHolder('MARIA SOLIS SOLIS')).toBe(false)
  })
})

/** Two paydays a month, I and II Quincena, with the period in the description. */
function quincenas(months: number[], pay: (month: number) => number) {
  return months.flatMap((m) => {
    const name = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'][m - 1]
    const mm = String(m).padStart(2, '0')
    return [
      bankRow(`2026-${mm}-15`, pay(m), { kind: 'payroll', direction: 'in', description: `I Quincena ${name} 2026` }),
      // The second quincena of a month lands on the 1st of the next one when the 30th is a weekend.
      m === 4
        ? bankRow('2026-05-01', pay(m), { kind: 'payroll', direction: 'in', description: `II Quincena ${name} 2026` })
        : bankRow(`2026-${mm}-28`, pay(m), { kind: 'payroll', direction: 'in', description: `II Quincena ${name} 2026` }),
    ]
  })
}

describe('salary', () => {
  const pay = (month: number) => (month >= 7 ? 424000 : 400000)
  const rows = [
    ...quincenas([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], pay),
    bankRow('2026-12-12', 800000, { kind: 'payroll', direction: 'in', description: 'AGUINALDO 2026' }),
    bankRow('2026-05-20', 150000, { kind: 'other', direction: 'in', description: 'SU FCL A TIEMPO CON BAC OPC' }),
  ]
  const data = buildWrapped(statementSet(accounts, rows))

  it('counts paydays without the aguinaldo and the FCL', () => {
    expect(data.salary).toMatchObject({
      paydays: 22,
      total: { crc: 12 * 400000 + 10 * 424000, usd: 0, totalCrc: 9040000 },
      typical: { amount: 400000, currency: 'CRC' },
      biggest: { amount: 424000, currency: 'CRC', date: '2026-07-15' },
      aguinaldo: { amount: 800000, currency: 'CRC' },
      fcl: { amount: 150000, currency: 'CRC' },
      paydayMultiplier: null,
      paydaySpend: null,
    })
  })

  it('dates a raise by pay period even when a payday slips into the next month', () => {
    expect(data.salary!.raise).toEqual({ month: '2026-07', change: 0.06 })
    expect(payPeriod(bankRow('2026-05-01', 1, { description: 'II Quincena Abril 2026' }))).toBe('2026-04')
    expect(payPeriod(bankRow('2026-01-02', 1, { description: 'II Quincena Diciembre' }))).toBe('2025-12')
    expect(payPeriod(bankRow('2026-03-14', 1, { description: 'Salario' }))).toBe('2026-03')
  })

  it('finds no raise when pay stays flat or rises less than 3 %', () => {
    const flat = buildWrapped(statementSet(accounts, quincenas([1, 2, 3, 4, 5, 6], (m) => (m >= 4 ? 408000 : 400000))))
    expect(flat.salary!.raise).toBeNull()
  })

  it('measures card spend around paydays', () => {
    const withCards = buildWrapped(
      statementSet(
        [...accounts, { id: 'cc:1111', kind: 'credit-card', label: 'VISA ···1111' }],
        [
          bankRow('2026-03-01', 400000, { kind: 'payroll', direction: 'in', description: 'Salario' }),
          tx({ date: '2026-03-02', amount: 9000, kind: 'purchase', description: 'TIENDA UNO', accountId: 'cc:1111' }),
          tx({ date: '2026-03-10', amount: 1000, kind: 'purchase', description: 'TIENDA UNO', accountId: 'cc:1111' }),
        ],
      ),
    )
    // 9 000 over 3 paydays against 1 000 over the 7 other days.
    expect(withCards.salary!.paydayMultiplier).toBe(21)
    // 9 000 over 3 paydays is 3 000 a day; 1 000 over 7 other days is 143.
    expect(withCards.salary!.paydaySpend).toEqual({ paydayCrc: 3000, otherCrc: 143 })
    // Two purchases are too few to call it a habit.
    expect(withCards.persona.title).not.toBe('Quincena en llamas')
  })

  it('names the payday persona once there are enough purchases to tell', () => {
    const card = { id: 'cc:1111', kind: 'credit-card' as const, label: 'VISA ···1111' }
    const buy = (date: string, amount: number) => tx({ date, amount, kind: 'purchase', description: 'TIENDA UNO', accountId: card.id })
    const rows = [
      bankRow('2026-03-01', 400000, { kind: 'payroll', direction: 'in', description: 'Salario' }),
      ...Array.from({ length: 10 }, () => buy('2026-03-02', 3000)),
      ...Array.from({ length: 20 }, (_, i) => buy(`2026-03-${String(5 + i).padStart(2, '0')}`, 500)),
    ]
    const data = buildWrapped(statementSet([...accounts, card], rows))
    // 30 000 over 3 paydays against 10 000 over the 21 other days.
    expect(data.salary!.paydayMultiplier).toBe(21)
    expect(data.persona).toEqual({ title: 'Quincena en llamas', reason: 'El día de pago y los dos siguientes gastás 21 veces lo de un día normal.' })
  })
})

describe('persona and SINPE', () => {
  // Far more SINPE than anyone needs to be called a heavy user, for more money than the card spend.
  const sends = Array.from({ length: 200 }, (_, i) => sinpe(`2026-${String(1 + (i % 12)).padStart(2, '0')}-10`, 20000, 'out'))

  it('never names the persona for SINPE when there are card purchases to read: nearly everyone sends a lot of it', () => {
    const card = { id: 'cc:1111', kind: 'credit-card' as const, label: 'VISA ···1111' }
    const buys = Array.from({ length: 12 }, (_, i) => tx({ date: `2026-${String(1 + i).padStart(2, '0')}-05`, amount: 8000, kind: 'purchase', description: 'TIENDA UNO', accountId: card.id }))
    const data = buildWrapped(statementSet([...accounts, card], [...sends, ...buys]))
    expect(data.sinpe!.sent.count).toBe(200)
    expect(data.persona.title).not.toBe('SINPE en las venas')
  })

  it('falls back on SINPE when accounts are all there is', () => {
    expect(buildWrapped(statementSet(accounts, sends)).persona.title).toBe('SINPE en las venas')
  })
})

describe('deductions', () => {
  it('sums the months of salary, each estimated on its own net', () => {
    const rows = quincenas([1, 2, 3, 4, 5, 6], () => 425000)
    const deductions = buildWrapped(statementSet(accounts, rows)).deductions!
    // 12 paydays twice a month = 6 months of net 850 000 → gross 1 000 000 each.
    expect(deductions).toEqual({
      months: 6,
      grossCrc: 6_000_000,
      cajaCrc: 600_000,
      rentaCrc: 300_000,
      share: 0.15,
      employerCrc: 1_560_000,
    })
  })

  it('counts monthly paydays as one month each and converts dollar pay at the day’s rate', () => {
    const rows = [1, 2, 3].map((m) =>
      bankRow(`2026-0${m}-28`, 1700, { accountId: BANK_USD.id, currency: 'USD', kind: 'payroll', direction: 'in', description: 'Salario' }),
    )
    const data = buildWrapped(statementSet(accounts, rows), { rates: { '2026-01-28': 500, '2026-02-28': 500, '2026-03-28': 500 } })
    expect(paydaysPerMonth(rows)).toBe(1)
    expect(data.deductions!.months).toBe(3)
    expect(data.deductions!.grossCrc).toBe(3 * 1_000_000)
  })

  it('is null without payroll or without a tax table for the year', () => {
    expect(buildWrapped(statementSet(accounts, [sinpe('2026-05-10', 4000, 'in')])).deductions).toBeNull()
    const old = buildWrapped(statementSet(accounts, [bankRow('2019-05-01', 1, { kind: 'payroll', direction: 'in', description: 'Salario' })]))
    expect(old.salary!.paydays).toBe(1)
    expect(old.deductions).toBeNull()
  })

  it('reaches the digest as a paydays band, the raise month and percent, and a share', () => {
    const data = buildWrapped(statementSet(accounts, quincenas([1, 2, 3, 4, 5, 6, 7, 8], (m) => (m >= 5 ? 450000 : 425000))))
    expect(buildDigest(data).salary).toEqual({ paydays: '6-20', raise: { month: '2026-05', percent: 6 }, withheldShare: 0.15 })
  })
})

describe('cash withdrawals', () => {
  it('are counted on the SINPE section', () => {
    const data = buildWrapped(
      statementSet(accounts, [
        sinpe('2026-05-10', 4000, 'out', 'Pan'),
        bankRow('2026-05-11', 20000, { kind: 'cash-withdrawal', description: 'RET. S/TARJETA ATM' }),
        bankRow('2026-05-12', 10000, { kind: 'cash-withdrawal', description: 'RET. S/TARJETA ATM' }),
      ]),
    )
    expect(data.sinpe!.cashWithdrawals).toBe(2)
  })
})
