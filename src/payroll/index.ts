import { PAYROLL_YEARS, type PayrollYear } from './tables.ts'

export interface MonthlyDeductions {
  /** Gross monthly salary, colones. */
  grossCrc: number
  /** Worker contribution to the Caja (CCSS and Banco Popular). */
  cajaCrc: number
  /** Income tax withheld on the salary. */
  rentaCrc: number
  /** Social charges the employer pays on top of the gross. */
  employerCrc: number
}

const sumRates = (rates: object): number =>
  (Object.values(rates) as number[]).reduce((total, rate) => total + rate, 0)

/** The table in force in `year`: the latest one not after it. */
function tableFor(year: number): PayrollYear | null {
  return PAYROLL_YEARS.findLast((table) => table.year <= year) ?? null
}

/** Monthly salary tax on an integer gross, in hundredths of a colón (exact). */
function rentaHundredths(grossCrc: number, table: PayrollYear): number {
  let hundredths = 0
  const brackets = table.renta
  for (let i = 0; i < brackets.length; i++) {
    const { fromCrc, ratePct } = brackets[i]
    if (grossCrc <= fromCrc) break
    const toCrc = brackets[i + 1]?.fromCrc ?? Infinity
    hundredths += (Math.min(grossCrc, toCrc) - fromCrc) * ratePct
  }
  return hundredths
}

/**
 * The worker's total withholding is rounded once and renta takes the
 * remainder after the rounded Caja share, so renta can sit one colón off its
 * own rounding. Rounding Caja and renta separately would let the net fall by a
 * colón as the gross rises and let three grosses share one net; this way the
 * net never falls and at most two adjacent grosses share it.
 */
function deductions(grossCrc: number, table: PayrollYear): MonthlyDeductions {
  const cajaTenThousandths = grossCrc * sumRates(table.worker)
  const withheldCrc = Math.round((cajaTenThousandths + rentaHundredths(grossCrc, table) * 100) / 10_000)
  const cajaCrc = Math.round(cajaTenThousandths / 10_000)
  return {
    grossCrc,
    cajaCrc,
    rentaCrc: withheldCrc - cajaCrc,
    employerCrc: Math.round((grossCrc * sumRates(table.employer)) / 10_000),
  }
}

/**
 * Worker Caja, renta and employer charges on a gross monthly salary in `year`,
 * for one salaried job with no tax credits. The gross is rounded to colones.
 * Null when `year` is earlier than the first table; a year later than the
 * last table uses the last one.
 */
export function deductionsFromGross(grossCrc: number, year: number): MonthlyDeductions | null {
  const table = tableFor(year)
  return table && deductions(Math.round(grossCrc), table)
}

/**
 * The gross salary and withholdings that leave `netCrc` in hand in one month
 * of `year`, for one salaried job with no tax credits and no other deductions.
 * Null when `year` is earlier than the first table; a year later than the
 * last table uses the last one.
 */
export function estimateFromNet(netCrc: number, year: number): MonthlyDeductions | null {
  const table = tableFor(year)
  if (!table) return null
  // The net never falls as the gross rises (see `deductions`), so bisect for
  // the smallest gross reaching it.
  const reaches = (grossCrc: number) => {
    const d = deductions(grossCrc, table)
    return d.grossCrc - d.cajaCrc - d.rentaCrc >= netCrc
  }
  let low = 0
  let high = Math.max(1, Math.ceil(netCrc))
  while (!reaches(high)) high *= 2
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (reaches(mid)) high = mid
    else low = mid + 1
  }
  return deductions(low, table)
}
