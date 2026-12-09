import { describe, expect, it } from 'vitest'
import { supportedLine } from './banks'

describe('supportedLine', () => {
  it('lists one bank, or several joined as a sentence', () => {
    expect(supportedLine(['bac'])).toBe('Funciona con BAC.')
    expect(supportedLine(['bac', 'bcr'])).toBe('Funciona con BAC y BCR.')
    expect(supportedLine(['bac', 'bcr', 'promerica'])).toBe('Funciona con BAC, BCR y Promerica.')
  })
})
