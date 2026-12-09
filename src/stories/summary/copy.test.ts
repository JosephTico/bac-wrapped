import { describe as suite, expect, it } from 'vitest'
import type { CategoryStat, WrappedData } from '../../insights/types'
import { sampleWrapped } from '../../sample/wrapped'
import { observations } from '../observations/copy'
import { categories, describe } from './copy'

const money = (totalCrc: number) => ({ crc: totalCrc, usd: 0, totalCrc })

/** An invented category holding `share` of the spend. */
function category(id: CategoryStat['id'], label: string, share: number): CategoryStat {
  return { id, label, count: 10, total: money(share * 1_000_000), share, topMerchant: 'Comercio Ejemplo', merchants: [] }
}

const withCategories = (list: CategoryStat[] | null): WrappedData => ({ ...sampleWrapped, categories: list, narrative: null })

suite('the catch-all category on the summary ticket', () => {
  it('is left out even when it holds most of the spend', () => {
    const data = withCategories([category('other', 'Otros', 0.85), category('groceries', 'Súper', 0.1), category('fuel', 'Gasolina', 0.05)])
    expect(categories(data).map((entry) => entry.label)).toEqual(['Súper', 'Gasolina'])
    expect(describe(data)).toContain('En qué se te fue: Súper, Gasolina.')
  })

  it('does not take one of the three places from a named category', () => {
    const data = withCategories([category('groceries', 'Súper', 0.4), category('other', 'Otros', 0.3), category('fuel', 'Gasolina', 0.2), category('health', 'Salud', 0.1)])
    expect(categories(data).map((entry) => entry.label)).toEqual(['Súper', 'Gasolina', 'Salud'])
  })

  it('leaves no category list when nothing else is left', () => {
    const data = withCategories([category('other', 'Otros', 1)])
    expect(categories(data)).toEqual([])
    expect(describe(data)).not.toContain('En qué se te fue')
  })
})

suite('the catch-all category in the built-in observations', () => {
  it('judges the first real category, not the catch-all above it', () => {
    const line = 'Se nota que no cocinás mucho.'
    expect(observations(withCategories([category('other', 'Otros', 0.6), category('delivery', 'Delivery', 0.3)]))).toContain(line)
    expect(observations(withCategories([category('other', 'Otros', 0.6), category('groceries', 'Súper', 0.3)]))).not.toContain(line)
  })
})
