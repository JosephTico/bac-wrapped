import { describe, expect, it } from 'vitest'
import { LIST_HEIGHT, NOTE, ROW_PAD, blockHeight, rowHeights } from './layout'

/** A frame's units in px: the 1080×1920 poster, and a phone that is taller for its width. */
const FRAMES = { poster: { cqi: 10.8, cqb: 19.2 }, phone: { cqi: 3.9, cqb: 8.44 } }

describe('what a month row sets against its bar', () => {
  it.each(Object.entries(FRAMES))('keeps a one-line era over its sticker inside the bar of a twelve-month list (%s)', (_, { cqi, cqb }) => {
    const bar = rowHeights(12, 0, cqi, cqb).rest - 2 * ROW_PAD * cqb
    expect(blockHeight(1, true, NOTE * cqi, cqb)).toBeLessThanOrEqual(bar)
  })

  it.each(Object.entries(FRAMES))('gives a two-line era over its sticker a row that holds it (%s)', (_, { cqi, cqb }) => {
    const { tall, rest } = rowHeights(12, 1, cqi, cqb)
    expect(blockHeight(2, true, NOTE * cqi, cqb)).toBeLessThanOrEqual(tall - 2 * ROW_PAD * cqb)
    // The other eleven share what the tall one leaves, and the list still ends where it should.
    expect(tall + 11 * rest).toBeCloseTo(LIST_HEIGHT * cqb, 6)
    expect(blockHeight(1, false, NOTE * cqi, cqb)).toBeLessThanOrEqual(rest - 2 * ROW_PAD * cqb)
  })

  it('counts the sticker only when it sits under the era', () => {
    const { cqi, cqb } = FRAMES.poster
    const note = NOTE * cqi
    expect(blockHeight(1, true, note, cqb)).toBeGreaterThan(blockHeight(1, false, note, cqb) + note * 0.9)
    expect(blockHeight(2, false, note, cqb)).toBe(2 * blockHeight(1, false, note, cqb))
  })
})
