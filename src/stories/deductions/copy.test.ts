import { describe as suite, expect, it } from 'vitest'
import type { DeductionsInsight } from '../../insights/types'
import { closing, closingShare, cuts, line, setHalves } from './copy'

/** An invented year of salary; each test changes what was withheld. */
function deductions(over: Partial<DeductionsInsight>): DeductionsInsight {
  const base = { months: 12, grossCrc: 10_000_000, cajaCrc: 1_083_000, rentaCrc: 1_110_000, employerCrc: 2_667_000 }
  const merged = { ...base, ...over }
  return { ...merged, share: (merged.cajaCrc + merged.rentaCrc) / merged.grossCrc }
}

suite('the shares under CAJA and RENTA', () => {
  it('prints the Caja share with the two decimals its legal rate has', () => {
    expect(cuts(deductions({}))[0].note).toEqual(['10,83%'])
    expect(cuts(deductions({ cajaCrc: 1_067_000 }))[0].note).toEqual(['10,67%'])
  })

  it('drops decimals the share does not have', () => {
    expect(cuts(deductions({ cajaCrc: 1_050_000 }))[0].note).toEqual(['10,5%'])
    expect(cuts(deductions({ cajaCrc: 1_100_000 }))[0].note).toEqual(['11%'])
  })

  it('says the income tax figure is an average, to one decimal', () => {
    expect(cuts(deductions({}))[1].note).toEqual(['11,1%', 'en promedio'])
    expect(cuts(deductions({ rentaCrc: 535_000 }))[1].note).toEqual(['5,4%', 'en promedio'])
  })

  it('says nothing was withheld when the pay is under the exempt bracket', () => {
    const [, renta] = cuts(deductions({ rentaCrc: 0 }))
    expect(renta.note).toEqual(['No te', 'rebajaron'])
    expect(renta.share).toBe(0)
  })

  it('copes with a salary of zero', () => {
    expect(cuts(deductions({ grossCrc: 0, cajaCrc: 0, rentaCrc: 0 })).map((cut) => cut.note[0])).toEqual(['0%', 'No te'])
  })
})

suite('the two sentences under the figure', () => {
  /** Every character is one unit wide. */
  const width = (text: string) => text.length

  it('sets a sentence on one line when it fits, the space between its halves counted', () => {
    expect(setHalves(['uno dos', 'tres'], width, 12)).toEqual(['uno dos tres'])
    expect(setHalves(['uno dos', 'tres'], width, 11)).toEqual(['uno dos', 'tres'])
  })

  it('never ends a line on a preposition', () => {
    const halves = [line(deductions({})), closing(deductions({})), closingShare(deductions({}))]
    for (const [head] of halves) expect(head).not.toMatch(/ (de|en|a|con|por)$/)
    expect(line(deductions({}))).toEqual(['No te llegaron ₡22', 'de cada ₡100 que ganaste.'])
  })

  it('names what the employer paid as an amount, or as a share when amounts are private', () => {
    expect(closing(deductions({})).join(' ')).toBe('Tu patrono puso ₡2\u00a0667\u00a0000 más en cargas sociales.')
    expect(closingShare(deductions({})).join(' ')).toBe('Tu patrono puso otro 27% en cargas sociales.')
  })
})
