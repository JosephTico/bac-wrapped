import { describe, expect, it } from 'vitest'
import { deductionsFromGross, estimateFromNet } from './index.ts'
import { PAYROLL_YEARS } from './tables.ts'

const forward = (grossCrc: number, year: number) => {
  const d = deductionsFromGross(grossCrc, year)
  if (!d) throw new Error(`no table for ${year}`)
  return d
}

describe('deductionsFromGross', () => {
  it('matches La Nación worked examples for 2023 (¢1.000.000 pays ¢5.900; ¢2.000.000 pays ¢136.850)', () => {
    expect(forward(1_000_000, 2023)).toEqual({
      grossCrc: 1_000_000,
      cajaCrc: 106_700,
      rentaCrc: 5_900,
      employerCrc: 266_700,
    })
    expect(forward(2_000_000, 2023).rentaCrc).toBe(136_850)
  })

  it('matches the La Nación worked example for 2024 (¢1.000.000 pays ¢7.100)', () => {
    expect(forward(1_000_000, 2024).rentaCrc).toBe(7_100)
  })

  it('matches the BDO 2025 payroll example (¢1.500.000 nets ¢1.279.070 with spouse and child credits)', () => {
    const d = forward(1_500_000, 2025)
    // 2025 monthly credits: spouse ¢2.600, child ¢1.720 (Hacienda CP-103-2024).
    expect(d.grossCrc - d.cajaCrc - d.rentaCrc + 2_600 + 1_720).toBe(1_279_070)
  })

  it('matches the sacarcuentas.com 2026 calculator (¢1.500.000: ¢162.450 CCSS, ¢65.850 renta)', () => {
    expect(forward(1_500_000, 2026)).toEqual({
      grossCrc: 1_500_000,
      cajaCrc: 162_450,
      rentaCrc: 65_850,
      employerCrc: 402_450,
    })
  })

  it('charges no renta up to the exempt ceiling', () => {
    expect(forward(918_000, 2026).rentaCrc).toBe(0)
    expect(forward(918_010, 2026).rentaCrc).toBe(1)
  })
})

describe('estimateFromNet', () => {
  const net = (grossCrc: number, year: number) => {
    const d = forward(grossCrc, year)
    return d.grossCrc - d.cajaCrc - d.rentaCrc
  }

  for (const { year, renta } of PAYROLL_YEARS) {
    it(`inverts the ${year} forward function in every bracket and at each edge`, () => {
      const edges = renta.map((b) => b.fromCrc)
      const grosses = [0, 1, 250_000, 600_000, 6_000_000, 12_345_678]
      for (const [i, edge] of edges.entries()) {
        grosses.push(edge - 1, edge, edge + 1)
        const next = edges[i + 1]
        if (next !== undefined) grosses.push(Math.round((edge + next) / 2), edge + 333, next - 777)
      }
      for (const gross of grosses) {
        const estimate = estimateFromNet(net(gross, year), year)
        expect(estimate, `gross ${gross}`).not.toBeNull()
        expect(Math.abs(estimate!.grossCrc - gross), `gross ${gross}`).toBeLessThanOrEqual(1)
        expect(net(estimate!.grossCrc, year)).toBe(net(gross, year))
      }
    })
  }

  it('returns the components of the solved gross', () => {
    expect(estimateFromNet(1_271_700, 2026)).toEqual(forward(1_500_000, 2026))
  })

  it('yields zero renta for a net below the exempt bracket', () => {
    const estimate = estimateFromNet(700_000, 2025)
    expect(estimate?.rentaCrc).toBe(0)
    expect(estimate?.grossCrc).toBe(Math.round(700_000 / (1 - 0.1067)))
  })

  it('is null before the first table', () => {
    expect(estimateFromNet(1_000_000, 2022)).toBeNull()
    expect(deductionsFromGross(1_000_000, 2022)).toBeNull()
  })

  it('uses the last table for later years', () => {
    expect(estimateFromNet(1_271_700, 2031)).toEqual(estimateFromNet(1_271_700, 2026))
  })
})
