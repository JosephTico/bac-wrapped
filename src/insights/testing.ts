/** Synthetic statement builders for tests. Every name and number here is made up. */

import type { Account, BankId, ParsedStatement, StatementSet, Transaction } from '../domain/types'

export const CARD_A: Account = { id: 'cc:1111', kind: 'credit-card', label: 'VISA ···1111', brand: 'VISA', loyaltyPlan: 'CASH BACK' }
export const CARD_B: Account = { id: 'cc:2222', kind: 'credit-card', label: 'MASTERCARD ···2222', brand: 'MASTERCARD' }
export const BANK_CRC: Account = {
  id: 'bank:CR00000000000000000001',
  kind: 'bank-account',
  label: 'CR00 ···0001',
  currency: 'CRC',
  accountNumber: '900000001',
}
export const BANK_USD: Account = {
  id: 'bank:CR00000000000000000002',
  kind: 'bank-account',
  label: 'CR00 ···0002',
  currency: 'USD',
  accountNumber: '900000002',
}

let nextId = 0

export function tx(fields: Partial<Transaction> & Pick<Transaction, 'date' | 'amount'>): Transaction {
  nextId += 1
  return {
    id: `t${nextId}`,
    accountId: CARD_A.id,
    description: 'MOVIMIENTO',
    currency: 'CRC',
    direction: 'out',
    kind: 'other',
    ...fields,
  }
}

/** A card purchase. `place` defaults to a domestic `Lugar`. */
export function purchase(
  date: string,
  description: string,
  amount: number,
  extra: Partial<Transaction> = {},
): Transaction {
  return tx({ date, description, amount, kind: 'purchase', place: 'JOSE_ CRI', ...extra })
}

export function refund(date: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return tx({ date, description, amount, kind: 'refund', direction: 'in', place: 'JOSE_ CRI', ...extra })
}

export function tax(date: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return tx({ date, description, amount, kind: 'tax', ...extra })
}

export function sinpe(date: string, amount: number, direction: 'in' | 'out', detail?: string): Transaction {
  return tx({
    date,
    amount,
    direction,
    accountId: BANK_CRC.id,
    kind: 'sinpe-movil',
    description: `SINPE MOVIL ${detail ?? ''}`.trim(),
    ...(detail ? { detail } : {}),
  })
}

export function bankRow(date: string, amount: number, fields: Partial<Transaction>): Transaction {
  return tx({ date, amount, accountId: BANK_CRC.id, ...fields })
}

/** One statement per account, holding that account's rows; `banks` gives an account's bank (BAC otherwise). */
export function statementSet(
  accounts: Account[],
  transactions: Transaction[],
  holderName: string | null = 'ANA MORA SOLIS',
  banks: Record<string, BankId> = {},
): StatementSet {
  const statements: ParsedStatement[] = accounts.map((account) => {
    const rows = transactions.filter((t) => t.accountId === account.id)
    const last = rows.map((t) => t.date).sort().at(-1) ?? '2026-12-31'
    return {
      fileName: `${account.id}.pdf`,
      bank: banks[account.id] ?? 'bac',
      kind: account.kind,
      statementDate: last,
      ...(holderName ? { holderName } : {}),
      accounts: [account],
      transactions: rows,
      controls: [],
    }
  })
  return { statements, accounts, transactions }
}
