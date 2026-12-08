import { describe, expect, it } from 'vitest'
import { fitText } from './text'

// Monospace stand-in: every character is half the font size wide.
const measure = (text: string, size: number) => text.length * size * 0.5

describe('fitText', () => {
  it('keeps the starting size when the text fits', () => {
    expect(fitText('Hola mundo', measure, { maxWidth: 100, size: 20 })).toEqual({ lines: ['Hola mundo'], size: 20 })
  })

  it('wraps on spaces within the width', () => {
    const { lines } = fitText('uno dos tres cuatro', measure, { maxWidth: 80, size: 20 })
    expect(lines).toEqual(['uno dos', 'tres', 'cuatro'])
    expect(lines.every((line) => measure(line, 20) <= 80)).toBe(true)
  })

  it('shrinks to respect maxLines', () => {
    const fitted = fitText('uno dos tres cuatro', measure, { maxWidth: 80, size: 20, minSize: 8, maxLines: 2 })
    expect(fitted.lines).toHaveLength(2)
    expect(fitted.size).toBeLessThan(20)
    expect(fitted.lines.every((line) => measure(line, fitted.size) <= 80)).toBe(true)
  })

  it('shrinks a single long word to fit the width', () => {
    const fitted = fitText('Supercalifragilístico', measure, { maxWidth: 100, size: 40, minSize: 5 })
    expect(fitted.lines).toEqual(['Supercalifragilístico'])
    expect(measure(fitted.lines[0], fitted.size)).toBeLessThanOrEqual(100)
  })

  it('cuts with an ellipsis at the minimum size', () => {
    const fitted = fitText('uno dos tres cuatro cinco seis', measure, { maxWidth: 40, size: 10, minSize: 10, maxLines: 2 })
    expect(fitted.size).toBe(10)
    expect(fitted.lines).toHaveLength(2)
    expect(fitted.lines[1].endsWith('…')).toBe(true)
    expect(fitted.lines.every((line) => measure(line, 10) <= 40)).toBe(true)
  })

  it('breaks on explicit newlines', () => {
    expect(fitText('uno\ndos', measure, { maxWidth: 1000, size: 10 }).lines).toEqual(['uno', 'dos'])
  })
})
