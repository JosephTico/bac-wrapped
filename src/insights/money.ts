import type { Currency } from '../domain/types'
import type { DualMoney } from './types'

/** Colones per US dollar when the caller gives no rate. Statements carry none. */
export const DEFAULT_CRC_PER_USD = 500

/** A running sum split by currency. */
export interface MoneySum {
  crc: number
  usd: number
}

export function emptySum(): MoneySum {
  return { crc: 0, usd: 0 }
}

export function addTo(sum: MoneySum, currency: Currency, amount: number): void {
  if (currency === 'CRC') sum.crc += amount
  else sum.usd += amount
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function toDual(sum: MoneySum, crcPerUsd: number): DualMoney {
  return { crc: round2(sum.crc), usd: round2(sum.usd), totalCrc: round2(sum.crc + sum.usd * crcPerUsd) }
}
