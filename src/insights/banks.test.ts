import { describe, expect, it } from 'vitest'
import type { Account, ParsedStatement, StatementSet, Transaction } from '../domain/types'
import { BANK_CRC, CARD_A, bankRow, purchase, sinpe, statementSet, tx } from './testing'
import { buildWrapped } from './wrapped'

/** Invented accounts at other banks; ids follow the parser's `cc:<bank>:<last4>` and `bank:<IBAN>`. */
const BCR_CARD: Account = { id: 'cc:bcr:1111', kind: 'credit-card', label: 'VISA ···1111', brand: 'VISA' }
const BCR_ACCOUNT: Account = { id: 'bank:CR00015200000000000099', kind: 'bank-account', label: 'CR00 ···0099', currency: 'CRC', accountNumber: '200000099' }
const PROMERICA_ACCOUNT: Account = { id: 'bank:CR00011600000000000077', kind: 'bank-account', label: 'CR00 ···0077', currency: 'CRC', accountNumber: '300000077' }

/** A debit-card purchase printed on an account statement: the parser gives the descriptor, and no `Lugar` here. */
const debit = (date: string, description: string, amount: number, account: Account, card = '4321') => {
  const { place: _place, ...row } = purchase(date, description, amount, { accountId: account.id, card })
  return row
}

describe('sets that mix banks', () => {
  it('counts debit-card purchases as spending, next to credit-card ones', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A, BCR_ACCOUNT],
        [purchase('2026-03-01', 'TIENDA UNO_ SAN', 10000), debit('2026-03-02', 'PANADERIA DEL BARRIO', 4000, BCR_ACCOUNT)],
        'ANA MORA SOLIS',
        { [BCR_ACCOUNT.id]: 'bcr' },
      ),
    )
    expect(data.totals).toMatchObject({ purchases: 2, spent: { crc: 14000, usd: 0, totalCrc: 14000 } })
    expect(data.merchants!.bySpend.map((m) => m.name)).toEqual(['Tienda Uno', 'Panaderia del Barrio'])
  })

  it('never counts a payment from an account to a card, so a purchase is counted once with both statements loaded', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A, BCR_ACCOUNT],
        [
          purchase('2026-03-01', 'TIENDA UNO_ SAN', 10000),
          // The account that pays the card, at another bank: a transfer, not a purchase.
          bankRow('2026-03-20', 10000, { accountId: BCR_ACCOUNT.id, kind: 'transfer', description: 'PAGO TARJETA BAC' }),
          bankRow('2026-03-21', 10000, { accountId: BCR_ACCOUNT.id, kind: 'card-payment', description: 'PAGO TARJETA' }),
          tx({ date: '2026-03-21', amount: 10000, direction: 'in', kind: 'card-payment', description: 'PAGO RECIBIDO' }),
        ],
        'ANA MORA SOLIS',
        { [BCR_ACCOUNT.id]: 'bcr' },
      ),
    )
    expect(data.totals).toMatchObject({ purchases: 1, spent: { crc: 10000, usd: 0, totalCrc: 10000 } })
  })

  it('lists the banks with BAC first, then by first statement', () => {
    const set = statementSet(
      [PROMERICA_ACCOUNT, BCR_ACCOUNT, CARD_A],
      [
        sinpe('2026-01-10', 1000, 'out', 'Pan'),
        bankRow('2026-02-01', 500, { accountId: PROMERICA_ACCOUNT.id, kind: 'fee', feeConcept: 'other', description: 'COMISION' }),
        debit('2026-01-05', 'PANADERIA DEL BARRIO', 4000, BCR_ACCOUNT),
        purchase('2026-06-01', 'TIENDA UNO_ SAN', 10000),
      ],
      'ANA MORA SOLIS',
      { [PROMERICA_ACCOUNT.id]: 'promerica', [BCR_ACCOUNT.id]: 'bcr' },
    )
    expect(buildWrapped(set).banks).toEqual(['bac', 'bcr', 'promerica'])
    expect(buildWrapped(statementSet([BANK_CRC], [sinpe('2026-01-10', 1000, 'out', 'Pan')])).banks).toEqual(['bac'])
  })

  it('tells same last digits at two banks apart, and names the bank on each card when there is more than one', () => {
    const bacCard: Account = { ...CARD_A, id: 'cc:1111', label: 'VISA ···1111' }
    const data = buildWrapped(
      statementSet(
        [bacCard, BCR_CARD, BCR_ACCOUNT],
        [
          purchase('2026-03-01', 'TIENDA UNO_ SAN', 30000, { accountId: bacCard.id }),
          purchase('2026-03-02', 'TIENDA DOS_ SAN', 20000, { accountId: BCR_CARD.id }),
          debit('2026-03-03', 'PANADERIA DEL BARRIO', 5000, BCR_ACCOUNT),
        ],
        'ANA MORA SOLIS',
        { [BCR_CARD.id]: 'bcr', [BCR_ACCOUNT.id]: 'bcr' },
      ),
    )
    expect(data.cards!.map((c) => [c.label, c.bank, c.kind, c.total.totalCrc])).toEqual([
      ['BAC · VISA ···1111', 'bac', 'credit', 30000],
      ['BCR · VISA ···1111', 'bcr', 'credit', 20000],
      ['BCR · Débito ···4321', 'bcr', 'debit', 5000],
    ])
  })

  it('keeps one bank’s card labels plain', () => {
    const data = buildWrapped(
      statementSet([CARD_A, BANK_CRC], [purchase('2026-03-01', 'TIENDA UNO_ SAN', 30000), debit('2026-03-03', 'PANADERIA DEL BARRIO', 5000, BANK_CRC, '9876')]),
    )
    expect(data.cards!.map((c) => c.label)).toEqual([CARD_A.label, 'Débito ···9876'])
  })

  it('sums bank costs across banks and reads interest only where a card statement prints it', () => {
    const data = buildWrapped(
      statementSet(
        [CARD_A, BCR_ACCOUNT, PROMERICA_ACCOUNT],
        [
          purchase('2026-03-01', 'TIENDA UNO_ SAN', 1000),
          bankRow('2026-03-05', 1500, { accountId: BCR_ACCOUNT.id, kind: 'fee', feeConcept: 'min-balance', description: 'CARGO SALDO' }),
          bankRow('2026-03-06', 800, { accountId: PROMERICA_ACCOUNT.id, kind: 'fee', feeConcept: 'atm', description: 'CAJERO RED' }),
          bankRow('2026-03-31', 40, { accountId: PROMERICA_ACCOUNT.id, kind: 'interest', direction: 'in', description: 'INTERES GANADO' }),
        ],
        'ANA MORA SOLIS',
        { [BCR_ACCOUNT.id]: 'bcr', [PROMERICA_ACCOUNT.id]: 'promerica' },
      ),
    )
    expect(data.bankCosts).toEqual({
      interest: { crc: 0, usd: 0, totalCrc: 0 },
      fees: { crc: 2300, usd: 0, totalCrc: 2300 },
      feeLines: [
        { concept: 'min-balance', count: 1, total: { crc: 1500, usd: 0, totalCrc: 1500 } },
        { concept: 'atm', count: 1, total: { crc: 800, usd: 0, totalCrc: 800 } },
      ],
      interestEarned: { crc: 40, usd: 0, totalCrc: 40 },
    })
    expect(data.rewards).toBeNull()
  })

  it('measures salary at one bank against card spending at another', () => {
    const card = (date: string, amount: number) => purchase(date, 'TIENDA UNO_ SAN', amount)
    const data = buildWrapped(
      statementSet(
        [CARD_A, PROMERICA_ACCOUNT],
        [
          bankRow('2026-03-01', 400000, { accountId: PROMERICA_ACCOUNT.id, kind: 'payroll', direction: 'in', description: 'PLANILLA' }),
          card('2026-03-02', 9000),
          card('2026-03-10', 1000),
        ],
        'ANA MORA SOLIS',
        { [PROMERICA_ACCOUNT.id]: 'promerica' },
      ),
    )
    expect(data.salary).toMatchObject({ paydays: 1, paydayMultiplier: 21 })
  })

  it('takes the dominant year across banks', () => {
    const statements = (account: Account, bank: ParsedStatement['bank'], rows: Transaction[]): ParsedStatement => ({
      fileName: `${account.id}.pdf`,
      bank,
      kind: account.kind,
      statementDate: rows.at(-1)!.date,
      accounts: [account],
      transactions: rows,
      controls: [],
    })
    const bacRows = [purchase('2025-12-20', 'TIENDA UNO_ SAN', 1000)]
    const bcrRows = [debit('2026-01-03', 'TIENDA DOS', 1000, BCR_ACCOUNT), debit('2026-01-04', 'TIENDA DOS', 1000, BCR_ACCOUNT)]
    const set: StatementSet = {
      statements: [statements(CARD_A, 'bac', bacRows), statements(BCR_ACCOUNT, 'bcr', bcrRows)],
      accounts: [CARD_A, BCR_ACCOUNT],
      transactions: [...bacRows, ...bcrRows],
    }
    const data = buildWrapped(set)
    expect(data.year).toBe(2026)
    expect(data.totals.purchases).toBe(2)
    expect(data.banks).toEqual(['bac', 'bcr'])
  })
})

describe('banks read with AI', () => {
  /** Invented banks the app has no parser for; ids follow `cc:other:<slug>:<last4>`. */
  const UNO_CARD: Account = { id: 'cc:other:banco-uno:1111', kind: 'credit-card', label: 'VISA ···1111', brand: 'VISA' }
  const DOS_CARD: Account = { id: 'cc:other:banco-dos:1111', kind: 'credit-card', label: 'VISA ···1111', brand: 'VISA' }
  const UNO_ACCOUNT: Account = { id: 'bank:other:banco-uno:0077', kind: 'bank-account', label: '···0077', currency: 'CRC' }
  const PRINTED: Record<string, string> = { [UNO_CARD.id]: 'Banco Uno', [DOS_CARD.id]: 'BANCO DOS S.A.', [UNO_ACCOUNT.id]: 'BANCO UNO' }

  /** Statements of the accounts in `PRINTED` become `other`, named and marked as the reading delivers them. */
  function read(accounts: Account[], rows: Transaction[]): StatementSet {
    const set = statementSet(accounts, rows, 'ANA MORA SOLIS', Object.fromEntries(Object.keys(PRINTED).map((id) => [id, 'other'])))
    return {
      ...set,
      statements: set.statements.map((statement) => {
        const name = PRINTED[statement.accounts[0].id]
        return name ? { ...statement, bankName: name, readWithAi: true } : statement
      }),
    }
  }

  it('keeps two unknown banks apart, cards with the same last digits included, and names each as printed', () => {
    const data = buildWrapped(
      read(
        [CARD_A, UNO_CARD, DOS_CARD],
        [
          purchase('2026-01-05', 'TIENDA UNO_ SAN', 30000),
          purchase('2026-02-05', 'Tienda Dos', 20000, { accountId: UNO_CARD.id }),
          purchase('2026-03-05', 'Tienda Tres', 10000, { accountId: DOS_CARD.id }),
        ],
      ),
    )
    expect(data.banks).toEqual(['bac', 'other', 'other'])
    expect(data.cards!.map((c) => [c.label, c.bank, c.bankName])).toEqual([
      ['BAC · VISA ···1111', 'bac', undefined],
      ['Banco Uno · VISA ···1111', 'other', 'Banco Uno'],
      ['BANCO DOS S.A. · VISA ···1111', 'other', 'BANCO DOS S.A.'],
    ])
  })

  it('takes one bank printed in two ways as one bank', () => {
    const data = buildWrapped(
      read(
        [UNO_CARD, UNO_ACCOUNT],
        [purchase('2026-02-05', 'Tienda Dos', 20000, { accountId: UNO_CARD.id }), purchase('2026-02-06', 'Panaderia Sol', 5000, { accountId: UNO_ACCOUNT.id, card: '4321' })],
      ),
    )
    expect(data.banks).toEqual(['other'])
    expect(data.cards!.map((c) => c.label)).toEqual(['VISA ···1111', 'Débito ···4321'])
  })

  it('uses the counterparty and the memo the reading gives, as given', () => {
    const data = buildWrapped(
      read(
        [UNO_ACCOUNT],
        [
          ...[1, 2, 3].map((day) =>
            bankRow(`2026-03-0${day}`, 15000, {
              accountId: UNO_ACCOUNT.id,
              kind: 'transfer',
              direction: 'in',
              description: 'Transferencia recibida',
              counterparty: { name: 'LUCIA FERNANDEZ ROJAS', organisation: false },
            }),
          ),
          { ...sinpe('2026-03-10', 4000, 'out', 'Pizza del viernes'), accountId: UNO_ACCOUNT.id },
          { ...sinpe('2026-03-11', 2500, 'out', 'Pases del bus'), accountId: UNO_ACCOUNT.id },
        ],
      ),
    )
    expect(data.people!.senders.map((s) => [s.name, s.count])).toEqual([['Lucia Fernandez Rojas', 3]])
    expect(data.sinpe!.memos.map((m) => m.detail)).toEqual(expect.arrayContaining(['Pizza del viernes', 'Pases del bus']))
  })
})
