import { describe, expect, it } from 'vitest'
import { supportedLine } from './banks'

describe('supportedLine', () => {
  it('lists one bank, or several joined as a sentence, and says the rest are read too', () => {
    expect(supportedLine(['bac'])).toBe('Probado con BAC, aunque es compatible con cualquier banco.')
    expect(supportedLine(['bac', 'bcr'])).toBe('Probado con BAC y BCR, aunque es compatible con cualquier banco.')
    expect(supportedLine(['bac', 'bcr', 'promerica'])).toBe('Probado con BAC, BCR y Promerica, aunque es compatible con cualquier banco.')
  })
})
