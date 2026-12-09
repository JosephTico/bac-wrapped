import { describe as suite, expect, it } from 'vitest'
import type { BankCostsInsight, DualMoney, WrappedData } from '../../insights/types'
import { sampleWrapped } from '../../sample/wrapped'
import { describe, extra, rows, teaser, verdictLines } from './copy'

const crc = (totalCrc: number): DualMoney => ({ crc: totalCrc, usd: 0, totalCrc })

/** Invented costs: fees of 9 000 and, by default, nothing else. */
function costs(over: Partial<BankCostsInsight> = {}): BankCostsInsight {
  return { interest: crc(0), fees: crc(9_000), feeLines: [{ concept: 'other', count: 4, total: crc(9_000) }], interestEarned: crc(0), ...over }
}

function wrapped(banks: WrappedData['banks'], bankCosts: BankCostsInsight, cards = 1): WrappedData {
  return { ...sampleWrapped, banks, bankCosts, coverage: { ...sampleWrapped.coverage, cards } }
}

/** Amounts print with the locale's spaces; the tests read the words around them. */
const words = (text: string) => text.replace(/\s+/g, ' ')

suite('bank-costs copy with several banks', () => {
  it('speaks of one bank in the singular and of several in the plural', () => {
    expect(teaser(costs(), 1)).toBe('El banco también te cobró.')
    expect(teaser(costs(), 2)).toBe('Los bancos también te cobraron.')
    expect(teaser(costs({ fees: crc(0), feeLines: [], interest: crc(1_500) }), 1)).toBe('El banco también te cobró.')
    expect(verdictLines(costs(), 1).slice(0, 2)).toEqual(['El banco', 'te costó'])
    expect(verdictLines(costs(), 3).slice(0, 2)).toEqual(['Los bancos', 'te costaron'])
  })

  it('opens on the interest earned when nothing was charged', () => {
    const earnedOnly = costs({ fees: crc(0), feeLines: [], interestEarned: crc(3_850) })
    expect(teaser(earnedOnly, 1)).toBe('El banco te pagó intereses.')
    expect(teaser(earnedOnly, 2)).toBe('Los bancos te pagaron intereses.')
    expect(rows(earnedOnly).map((row) => row.kind)).toEqual(['earned'])
  })

  it('keeps the plural when the accounts earned more than the banks charged', () => {
    const ahead = costs({ interestEarned: crc(20_000) })
    expect(verdictLines(ahead, 1).slice(0, 2)).toEqual(['Con el banco', 'saliste ganando'])
    expect(verdictLines(ahead, 2).slice(0, 2)).toEqual(['Con los bancos', 'saliste ganando'])
  })

  it('writes the text alternative for two banks with one generic kind of fee', () => {
    const text = words(describe(wrapped(['bac', 'bcr'], costs())))
    expect(text).toContain('Los bancos te cobraron ₡9 000 en comisiones.')
    expect(text).toContain('Los bancos te costaron ₡9 000.')
    expect(text).not.toContain('El banco')
  })

  it('names a single generic fee row without calling it "other"', () => {
    expect(rows(costs()).map((row) => row.label)).toEqual(['Comisiones'])
    expect(rows(costs({ feeLines: [{ concept: 'other', count: 1, total: crc(9_000) }] })).map((row) => row.label)).toEqual(['Comisión'])
  })

  it('says nothing about card interest when no credit card statement was loaded', () => {
    expect(extra(costs(), 0)).toBeNull()
    expect(extra(costs(), 2)).toBe('No pagaste intereses de tarjeta.')
    expect(extra(costs({ interest: crc(1_500) }), 2)).toBeNull()
    expect(describe(wrapped(['bcr'], costs(), 0))).not.toContain('intereses de tarjeta')
  })
})
