import { describe as suite, expect, it } from 'vitest'
import { formatColones, formatCount } from '../../format'
import type { RewardsInsight, RewardsPlan, WrappedData } from '../../insights/types'
import { claim, closings, describe, planRows } from './copy'

/** An invented plan in points whose unit has no published value. */
function plan(over: Partial<RewardsPlan>): RewardsPlan {
  return {
    accountId: 'cc:promerica:0000',
    label: 'Promerica · VISA ···0000',
    brand: 'VISA',
    plan: 'Puntos Viajeros',
    kind: 'points',
    balance: 4_200,
    earned: 12_000,
    lateDeduction: 300,
    valueCrc: null,
    balanceCrc: null,
    rate: null,
    ...over,
  }
}

suite('rewards in points with no value in colones', () => {
  const rewards: RewardsInsight = { plans: [plan({})], redeemed: null }

  it('leads with the points', () => {
    const { figures } = claim(rewards)
    expect(figures.map((figure) => [figure.format(figure.to), figure.money])).toEqual([[`${formatCount(12_000)} PUNTOS`, false]])
  })

  it('has no line in colones anywhere, in the story or read aloud', () => {
    const shown = [...planRows(rewards).flatMap((row) => [row.amount, row.note ?? '']), ...closings(rewards)].join(' ')
    expect(shown).not.toContain('₡')
    expect(describe({ rewards } as WrappedData)).not.toContain('₡')
  })

  it('names the card in a way that reads with a label that starts with its bank', () => {
    expect(planRows(rewards)[0].note).toBe('Con tu tarjeta Promerica · VISA ···0000.')
  })
})

suite('rewards with a plan that has a value and one that has not', () => {
  const cashback = plan({ accountId: 'cc:1111', label: 'MASTERCARD ···1111', brand: 'MASTERCARD', plan: 'Cash Back', kind: 'cashback', earned: 45_000, balance: 3_000, lateDeduction: 0, valueCrc: 45_000, balanceCrc: 3_000 })

  it('leads with the colones that were earned and keeps the points in their own row', () => {
    const rewards: RewardsInsight = { plans: [cashback, plan({ earned: 500 })], redeemed: null }
    expect(claim(rewards).figures.map((figure) => figure.format(figure.to))).toEqual([formatColones(45_000)])
    expect(planRows(rewards).map((row) => row.amount)).toEqual([formatColones(45_000), `${formatCount(500)} puntos`])
  })

  it('does not lead with zero colones when only the points earned something', () => {
    const idle = { ...cashback, earned: 0, valueCrc: 0 }
    const { figures } = claim({ plans: [plan({ earned: 500 }), idle], redeemed: null })
    expect(figures.map((figure) => [figure.format(figure.to), figure.money])).toEqual([[`${formatCount(500)} PUNTOS`, false]])
  })
})
