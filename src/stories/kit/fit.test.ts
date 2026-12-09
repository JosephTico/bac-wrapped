import { describe, expect, it } from 'vitest'
import { balance, fitBlock, stretchFor, type MeasuredLine } from './fit'

const STOPS = [50, 100, 150]

/** A stand-in font: every character is 10px wide at 100% and scales with the stretch. */
const widths = (text: string) => STOPS.map((stop) => (text.length * 10 * stop) / 100)

function line(text: string, extra: Partial<MeasuredLine> = {}): MeasuredLine {
  return { text, widths: widths(text), words: text.split(' ').map((word) => ({ text: word, widths: widths(word) })), space: widths(' '), ...extra }
}

describe('stretchFor', () => {
  it('interpolates between the measured stops', () => {
    // 10 characters: 50px at 50%, 100px at 100%, 150px at 150%.
    expect(stretchFor(widths('ABCDEFGHIJ'), 80, STOPS)).toEqual({ stretch: 80, fit: 'fitted', scale: 1 })
    expect(stretchFor(widths('ABCDEFGHIJ'), 125, STOPS)).toEqual({ stretch: 125, fit: 'fitted', scale: 1 })
  })

  it('follows a width axis that is not linear across the whole range', () => {
    // Narrow half grows 1px per point, wide half 3px per point.
    expect(stretchFor([50, 100, 250], 175, STOPS).stretch).toBe(125)
  })

  it('stays at the widest stretch when the line cannot reach the edge', () => {
    expect(stretchFor(widths('AB'), 200, STOPS)).toEqual({ stretch: 150, fit: 'short', scale: 1 })
  })

  it('honours a lower maximum stretch', () => {
    expect(stretchFor(widths('ABCDEFGHIJ'), 140, STOPS, 120)).toEqual({ stretch: 120, fit: 'short', scale: 1 })
  })

  it('scales down a line that is too wide at the narrowest stretch', () => {
    expect(stretchFor(widths('ABCDEFGHIJ'), 40, STOPS)).toEqual({ stretch: 50, fit: 'over', scale: 0.8 })
  })

  it('treats sub-pixel differences as a fit', () => {
    expect(stretchFor([50, 100, 150], 150.3, STOPS).fit).toBe('fitted')
    expect(stretchFor([50.2, 100, 150], 50, STOPS).fit).toBe('fitted')
  })

  it('stops condensing at the floor: a line that would need less is over there, not squeezed', () => {
    // 10 characters are 60px at 60% and 75px at 75%.
    expect(stretchFor(widths('ABCDEFGHIJ'), 60, STOPS).stretch).toBe(60)
    expect(stretchFor(widths('ABCDEFGHIJ'), 60, STOPS, 150, 75)).toEqual({ stretch: 75, fit: 'over', scale: 0.8 })
    expect(stretchFor(widths('ABCDEFGHIJ'), 90, STOPS, 150, 75)).toEqual({ stretch: 90, fit: 'fitted', scale: 1 })
  })
})

describe('balance', () => {
  it('splits words so the widest line is as narrow as possible', () => {
    // Greedy filling would give [30, 30, 30] + [60]; balanced is [30, 30] + [30, 60].
    expect(balance([30, 30, 30, 60], 10, 2)).toEqual([0, 2])
  })

  it('keeps one word per line when asked for as many lines as words', () => {
    expect(balance([10, 20, 30], 5, 3)).toEqual([0, 1, 2])
  })
})

describe('fitBlock', () => {
  it('gives every line its own stretch so all span the block', () => {
    const fitted = fitBlock([line('TU AÑO'), line('EN PLATA'), line('2026')], 80, STOPS)
    expect(fitted.map((f) => f.fit)).toEqual(['fitted', 'fitted', 'short'])
    expect(fitted[0].stretch).toBeCloseTo(133.33, 1)
    expect(fitted[1].stretch).toBe(100)
    // Four characters reach only 60px at 150%.
    expect(fitted[2].stretch).toBe(150)
  })

  it('wraps a line that does not fit at 50% into more fitted lines', () => {
    // 23 characters: 115px at 50%, wider than the 100px block.
    const fitted = fitBlock([line('SUPERMERCADO LA COLONIA')], 100, STOPS)
    expect(fitted.map((f) => f.text)).toEqual(['SUPERMERCADO', 'LA COLONIA'])
    expect(fitted.every((f) => f.fit === 'fitted' && f.source === 0)).toBe(true)
    expect(fitted[0].stretch).toBeCloseTo(83.33, 1)
    expect(fitted[1].stretch).toBe(100)
  })

  it('never returns a wrapped line wider than the block', () => {
    const fitted = fitBlock([line('UNO DOS TRES CUATRO CINCO SEIS SIETE')], 60, STOPS)
    for (const f of fitted) expect((f.text.length * 10 * f.stretch) / 100).toBeLessThanOrEqual(60.5)
  })

  it('scales down a single word that cannot be wrapped', () => {
    const [fitted] = fitBlock([line('ELECTRODOMÉSTICOS')], 68, STOPS)
    expect(fitted).toMatchObject({ text: 'ELECTRODOMÉSTICOS', stretch: 50, fit: 'over', scale: 0.8 })
  })

  it('wraps a name of several words before it would go below its floor', () => {
    // 14 characters: 90px wide at 64%, which a floor of 75 does not allow.
    expect(fitBlock([line('BARES Y FIESTA')], 90, STOPS).map((f) => f.text)).toEqual(['BARES Y FIESTA'])
    const fitted = fitBlock([line('BARES Y FIESTA', { min: 75 })], 90, STOPS)
    expect(fitted.map((f) => f.text)).toEqual(['BARES Y', 'FIESTA'])
    expect(fitted.every((f) => f.fit === 'fitted' && f.stretch >= 75)).toBe(true)
  })

  it('reports a single word too wide at its floor, so the name can be set smaller or run', () => {
    // 15 characters: 112.5px at 75%.
    const [fitted] = fitBlock([line('ENTRETENIMIENTO', { min: 75 })], 100, STOPS)
    expect(fitted).toMatchObject({ stretch: 75, fit: 'over' })
    expect(fitBlock([line('ENTRETENIMIENTO', { min: 75 })], 113, STOPS)[0]).toMatchObject({ fit: 'fitted' })
  })

  it('breaks a free sentence into lines near their natural width', () => {
    // 28 characters, 280px at 100%, in a 100px block: three lines.
    const fitted = fitBlock([line('Tu plata no se quedó quieta.', { free: true })], 100, STOPS)
    expect(fitted.map((f) => f.text)).toEqual(['Tu plata', 'no se quedó', 'quieta.'])
    expect(fitted.every((f) => f.fit === 'fitted')).toBe(true)
  })

  it('keeps a forced line whole when it fits', () => {
    expect(fitBlock([line('EN PLATA')], 300, STOPS).map((f) => f.text)).toEqual(['EN PLATA'])
  })
})
