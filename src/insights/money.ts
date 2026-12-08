import type { Currency, Transaction } from '../domain/types'
import { rateOn } from '../fx/rates'
import type { DualMoney } from './types'

/** Colones per US dollar when no BCCR rate covers a date. Statements carry none. */
export const DEFAULT_CRC_PER_USD = 500

/** A running sum split by currency, with its colones-equivalent accumulated row by row. */
export interface MoneySum {
  crc: number
  usd: number
  totalCrc: number
}

export function emptySum(): MoneySum {
  return { crc: 0, usd: 0, totalCrc: 0 }
}

/** Adds `amount` in its own currency and `crc`, the same amount in colones. Negative values subtract. */
export function addTo(sum: MoneySum, currency: Currency, amount: number, crc: number): void {
  if (currency === 'CRC') sum.crc += amount
  else sum.usd += amount
  sum.totalCrc += crc
}

export function mergeInto(sum: MoneySum, other: MoneySum): void {
  sum.crc += other.crc
  sum.usd += other.usd
  sum.totalCrc += other.totalCrc
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function toDual(sum: MoneySum): DualMoney {
  return { crc: round2(sum.crc), usd: round2(sum.usd), totalCrc: round2(sum.totalCrc) }
}

/**
 * Turns dollar rows into colones: each at the BCCR rate of its own date (or
 * the closest earlier one), else at `fallback`. Remembers whether every
 * dollar amount found a BCCR rate, and the rates applied to card purchases.
 */
export class Converter {
  readonly fallback: number
  private readonly rates: Record<string, number> | undefined
  private readonly byDate = new Map<string, number | null>()
  private missed = false
  private purchaseUsd = 0
  private purchaseCrc = 0

  constructor(rates: Record<string, number> | undefined, fallback: number) {
    this.rates = rates && Object.keys(rates).length ? rates : undefined
    this.fallback = fallback
  }

  /** Colones per dollar on `date`. */
  rate(date: string): number {
    if (!this.rates) {
      this.missed = true
      return this.fallback
    }
    let rate = this.byDate.get(date)
    if (rate === undefined) {
      rate = rateOn(this.rates, date)
      this.byDate.set(date, rate)
    }
    if (rate === null) {
      this.missed = true
      return this.fallback
    }
    return rate
  }

  /** The row's amount in colones, unsigned. */
  toCrc(tx: Transaction): number {
    if (tx.currency === 'CRC') return tx.amount
    const crc = tx.amount * this.rate(tx.date)
    if (tx.kind === 'purchase') {
      this.purchaseUsd += tx.amount
      this.purchaseCrc += crc
    }
    return crc
  }

  /** `bccr` when rates were given and every dollar amount converted so far found one. */
  get kind(): 'bccr' | 'fixed' {
    return this.rates && !this.missed ? 'bccr' : 'fixed'
  }

  /**
   * With `bccr`, the spend-weighted mean of the rates applied to card
   * purchases (or the rate of `date` without dollar purchases); else `fallback`.
   */
  meanRate(date: string): number {
    if (this.kind === 'fixed') return this.fallback
    if (this.purchaseUsd > 0) return round2(this.purchaseCrc / this.purchaseUsd)
    return round2(rateOn(this.rates!, date) ?? this.fallback)
  }
}
