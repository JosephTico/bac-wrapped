/** Sections built from bank account rows: people, salary and deductions. */

import type { Currency, StatementSet, Transaction } from '../domain/types'
import { estimateFromNet } from '../payroll'
import { dayNumber } from './dates'
import { addTo, emptySum, mergeInto, round2, toDual, type MoneySum } from './money'
import { isOrganisation, plainText } from '../domain/counterparty'
import { writtenMemo } from '../domain/memos'
import { titleCase } from './normalize'
import type { DeductionsInsight, Money, PeopleInsight, SalaryInsight } from './types'

type ToCrc = (tx: Transaction) => number

const MAX_SENDERS = 5
const MIN_COLLECTION = 3
/** Net pay must stay this far above the earlier months to count as a raise. */
const RAISE_MIN_CHANGE = 0.03
/** Pay periods after a raise needed to say pay stayed up. */
const RAISE_MIN_PERIODS_AFTER = 2
/** A median gap between paydays up to this many days means two paydays a month. */
const BIWEEKLY_MAX_GAP_DAYS = 20
/** A median gap up to this many days means weekly pay. */
const WEEKLY_MAX_GAP_DAYS = 10
const WEEKS_PER_MONTH = 52 / 12

function accountDigits(value: string): string {
  return value.replace(/\D/g, '').replace(/^0+/, '')
}

function loadedAccounts(set: StatementSet): Set<string> {
  return new Set(set.accounts.flatMap((a) => (a.accountNumber ? [accountDigits(a.accountNumber)] : [])))
}

/**
 * Recognises the holder's own name as a counterparty, in any word order and
 * with the tail cut short (`ANA MORA SO`, `MORA SOLIS ANA`): every word is one
 * of the holder's, except that the last may be the start of one.
 */
export function holderMatcher(set: StatementSet): (name: string) => boolean {
  const holder = set.statements.find((s) => s.holderName?.trim())?.holderName
  const own = holder ? plainText(holder).split(' ') : []
  if (own.length < 2) return () => false
  return (name) => {
    const words = plainText(name).split(' ').filter(Boolean)
    if (words.length < 2 || words.length > own.length) return false
    const left = [...own]
    return words.every((word, index) => {
      const at = index === words.length - 1 ? left.findIndex((w) => w.startsWith(word)) : left.indexOf(word)
      if (at < 0) return false
      left.splice(at, 1)
      return true
    })
  }
}

interface Tally {
  count: number
  sum: MoneySum
}

function tally(map: Map<string, Tally>, key: string, tx: Transaction, toCrc: ToCrc): void {
  let entry = map.get(key)
  if (!entry) {
    entry = { count: 0, sum: emptySum() }
    map.set(key, entry)
  }
  entry.count += 1
  addTo(entry.sum, tx.currency, tx.amount, toCrc(tx))
}

export function buildPeople(bankRows: Transaction[], set: StatementSet, toCrc: ToCrc): PeopleInsight | null {
  const isHolder = holderMatcher(set)
  const own = loadedAccounts(set)

  const senders = new Map<string, Tally>()
  for (const tx of bankRows) {
    // The parser names the counterparty of a transfer whatever the bank prints; an account number alone names nobody.
    if (tx.direction !== 'in' || tx.kind !== 'transfer' || !tx.counterparty || tx.counterparty.organisation) continue
    const name = plainText(tx.counterparty.name)
    if (!name || isHolder(name)) continue
    if (tx.counterpartyAccount && own.has(accountDigits(tx.counterpartyAccount))) continue
    tally(senders, name, tx, toCrc)
  }
  // The same sender printed at different cut lengths (`ANA MORA SO`, `ANA MORA SOLIS`) is one sender.
  const keys = [...senders.keys()].sort((a, b) => b.length - a.length)
  for (const short of keys) {
    const long = keys.find((k) => k.length > short.length && k.startsWith(short) && short.includes(' '))
    if (!long || !senders.has(short)) continue
    const target = senders.get(long)!
    const source = senders.get(short)!
    target.count += source.count
    mergeInto(target.sum, source.sum)
    senders.delete(short)
  }

  const people: PeopleInsight = {
    senders: [...senders]
      .map(([name, t]) => ({ name: titleCase(name), count: t.count, total: toDual(t.sum) }))
      .sort((a, b) => b.total.totalCrc - a.total.totalCrc || b.count - a.count)
      .slice(0, MAX_SENDERS),
    collection: buildCollection(bankRows, toCrc, set),
  }
  return people.senders.length || people.collection ? people : null
}

/** Fewer written memos than this on a collection day are not worth showing. */
const MIN_COLLECTION_MEMOS = 2

function buildCollection(bankRows: Transaction[], toCrc: ToCrc, set: StatementSet): PeopleInsight['collection'] {
  const holder = set.statements.find((s) => s.holderName?.trim())?.holderName
  const ownWords = new Set(holder ? plainText(holder).split(' ') : [])
  const isOwnName = (text: string) => ownWords.size > 0 && plainText(text).split(' ').every((word) => ownWords.has(word))

  const days = new Map<string, Transaction[]>()
  for (const tx of bankRows) {
    if (tx.kind !== 'sinpe-movil' || tx.direction !== 'in') continue
    // A company paying by SINPE Móvil is not a friend chipping in.
    if (tx.detail && isOrganisation(tx.detail)) continue
    const list = days.get(tx.date)
    if (list) list.push(tx)
    else days.set(tx.date, [tx])
  }
  let best: NonNullable<PeopleInsight['collection']> | null = null
  for (const [date, rows] of days) {
    if (rows.length < MIN_COLLECTION) continue
    const totalCrc = round2(rows.reduce((sum, tx) => sum + toCrc(tx), 0))
    if (best && (rows.length < best.count || (rows.length === best.count && totalCrc <= best.totalCrc))) continue
    const memos = rows.flatMap((tx) => {
      const memo = writtenMemo(tx.detail)
      return memo && !isOwnName(memo) ? [memo] : []
    })
    best = { date, count: rows.length, totalCrc, memos: memos.length >= MIN_COLLECTION_MEMOS ? memos : [] }
  }
  return best
}

/**
 * The credits that make up a salary: regular paydays, and the aguinaldo and
 * FCL apart from them. The salario escolar is none of them: it is the year's
 * deferred pay, exempt from renta (Ley 7092 art. 35 f), and would read as one
 * odd payday.
 */
export interface Income {
  paydays: Transaction[]
  aguinaldo: Transaction[]
  fcl: Transaction[]
}

export function classifyIncome(bankRows: Transaction[]): Income {
  const income: Income = { paydays: [], aguinaldo: [], fcl: [] }
  for (const tx of bankRows) {
    if (tx.direction !== 'in') continue
    const text = plainText(tx.description)
    if (/\bAGUINALDO\b/.test(text)) income.aguinaldo.push(tx)
    else if (/\bFCL\b/.test(text)) income.fcl.push(tx)
    else if (/\bSALARIO ESCOLAR\b/.test(text)) continue
    else if (tx.kind === 'payroll') income.paydays.push(tx)
  }
  return income
}

function largest(rows: Transaction[], toCrc: ToCrc): Transaction | null {
  return rows.reduce<Transaction | null>((best, tx) => (!best || toCrc(tx) > toCrc(best) ? tx : best), null)
}

function money(tx: Transaction | null): Money | null {
  return tx ? { amount: tx.amount, currency: tx.currency } : null
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const MONTHS = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']

/**
 * `YYYY-MM` of the pay period a payday belongs to: the month the description
 * names (`I Quincena Marzo`), else the month it arrived in. A period named
 * months after the payment date belongs to the year before.
 */
export function payPeriod(tx: Transaction): string {
  const words = plainText(tx.description).replace('SEPTIEMBRE', 'SETIEMBRE').split(' ')
  const named = MONTHS.findIndex((month) => words.includes(month))
  let year = Number(tx.date.slice(0, 4))
  if (named < 0) return tx.date.slice(0, 7)
  const paid = Number(tx.date.slice(5, 7)) - 1
  if (named - paid > 6) year -= 1
  else if (paid - named > 6) year += 1
  return `${year}-${String(named + 1).padStart(2, '0')}`
}

/**
 * The first pay period from which the mean payday stayed at least 3 % above
 * the median of the periods before it. Only periods with the usual number of
 * paydays compare, so a month with one quincena paid does not read as a cut.
 */
function findRaise(paydays: Transaction[], currency: Currency): SalaryInsight['raise'] {
  const periods = new Map<string, number[]>()
  for (const tx of paydays) {
    if (tx.currency !== currency) continue
    const period = payPeriod(tx)
    const list = periods.get(period)
    if (list) list.push(tx.amount)
    else periods.set(period, [tx.amount])
  }
  const usual = median([...periods.values()].map((list) => list.length))
  const series = [...periods]
    .filter(([, list]) => list.length === usual)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([month, list]) => ({ month, pay: list.reduce((a, b) => a + b, 0) / list.length }))
  for (let k = 1; k <= series.length - RAISE_MIN_PERIODS_AFTER; k++) {
    const before = median(series.slice(0, k).map((p) => p.pay))
    const after = series.slice(k).map((p) => p.pay)
    if (Math.min(...after) >= before * (1 + RAISE_MIN_CHANGE)) {
      return { month: series[k].month, change: round2(median(after) / before - 1) }
    }
  }
  return null
}

/** Mean daily card spend around paydays and on other days, and their ratio; null without card purchases. */
export interface PaydayEffect {
  multiplier: number
  spend: { paydayCrc: number; otherCrc: number }
}

export function buildSalary(
  income: Income,
  toCrc: ToCrc,
  paydayEffect: (dates: string[]) => PaydayEffect | null,
): SalaryInsight | null {
  const { paydays } = income
  if (!paydays.length) return null
  const total = emptySum()
  const byCurrency: Record<Currency, number[]> = { CRC: [], USD: [] }
  for (const tx of paydays) {
    addTo(total, tx.currency, tx.amount, toCrc(tx))
    byCurrency[tx.currency].push(tx.amount)
  }
  const currency: Currency = byCurrency.USD.length > byCurrency.CRC.length ? 'USD' : 'CRC'
  const biggest = largest(paydays, toCrc)!
  const effect = paydayEffect(paydays.map((tx) => tx.date))
  return {
    paydays: paydays.length,
    total: toDual(total),
    typical: { amount: round2(median(byCurrency[currency])), currency },
    biggest: { amount: biggest.amount, currency: biggest.currency, date: biggest.date },
    raise: findRaise(paydays, currency),
    aguinaldo: money(largest(income.aguinaldo, toCrc)),
    fcl: money(largest(income.fcl, toCrc)),
    paydayMultiplier: effect?.multiplier ?? null,
    paydaySpend: effect?.spend ?? null,
  }
}

/** Paydays a month, from the median gap between them: weekly, twice a month or monthly. */
export function paydaysPerMonth(paydays: Transaction[]): number {
  const days = paydays.map((tx) => dayNumber(tx.date)).sort((a, b) => a - b)
  const gaps = days.slice(1).map((day, i) => day - days[i])
  if (!gaps.length) return 1
  const gap = median(gaps)
  return gap <= WEEKLY_MAX_GAP_DAYS ? WEEKS_PER_MONTH : gap <= BIWEEKLY_MAX_GAP_DAYS ? 2 : 1
}

/**
 * Withholdings as the employer computes them: per month of salary, on that
 * month's own pay and with the table of that month's year, then summed. Renta
 * is tiered, so the tax of an average month would under-tax a year whose pay
 * changed. A `II Quincena Diciembre` paid on 2 January is December's pay and
 * takes December's table (Reglamento art. 60: pay belongs to the month it was
 * earned).
 *
 * Paydays are grouped by pay period (`payPeriod`); weekly paydays each stand
 * alone. A period with fewer paydays than its frequency (the first or last
 * month of the set) is scaled up to a full month, estimated, and counted for
 * its share of the month only. A period with more (an extra payment) is one
 * month holding all of it. Aguinaldo and FCL are not paydays (see
 * `classifyIncome`): both are exempt from renta and from the Caja.
 */
export function buildDeductions(income: Income, toCrc: ToCrc): DeductionsInsight | null {
  if (!income.paydays.length) return null
  const perMonth = paydaysPerMonth(income.paydays)
  const periods = new Map<string, Transaction[]>()
  for (const tx of income.paydays) {
    const key = perMonth === WEEKS_PER_MONTH ? tx.id : payPeriod(tx)
    periods.set(key, [...(periods.get(key) ?? []), tx])
  }
  let months = 0
  let grossCrc = 0
  let cajaCrc = 0
  let rentaCrc = 0
  let employerCrc = 0
  for (const rows of periods.values()) {
    const part = Math.min(rows.length, perMonth) / perMonth
    const netCrc = rows.reduce((sum, tx) => sum + toCrc(tx), 0)
    const year = Number(payPeriod(rows[0]).slice(0, 4))
    const month = estimateFromNet(netCrc / part, year)
    if (!month) continue
    months += part
    grossCrc += month.grossCrc * part
    cajaCrc += month.cajaCrc * part
    rentaCrc += month.rentaCrc * part
    employerCrc += month.employerCrc * part
  }
  if (grossCrc <= 0) return null
  return {
    months: round2(months),
    grossCrc: round2(grossCrc),
    cajaCrc: round2(cajaCrc),
    rentaCrc: round2(rentaCrc),
    share: (cajaCrc + rentaCrc) / grossCrc,
    employerCrc: round2(employerCrc),
  }
}
