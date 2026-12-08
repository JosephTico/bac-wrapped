import { describe, expect, it } from 'vitest'
import { isDefaultMemo, stripDefault, writtenMemo } from './memos'

describe('default memos', () => {
  it('recognises the texts the bank or the app fill in, cut at any length', () => {
    for (const text of [
      'Transferencia SINPE',
      'Transferencia SINP',
      'Transferencia SIN',
      'Transferencia SINPE Movil',
      'TRANSFERENCIA',
      'SINPE MOVIL',
      'SINPE Móvil',
      'Sinpe',
      'Sin descripción',
      'Sin_Descripcion',
      'Pago',
      'Envío',
      'Depósito',
      '  ',
    ]) {
      expect(isDefaultMemo(text), text).toBe(true)
    }
  })

  it('keeps what a person wrote, even when it starts like a default', () => {
    for (const text of ['Pago agua', 'Pago de 3 entradas', 'Transferencia del alquiler', 'Transferencia Sara', 'Sinpecito', 'Sin', 'Asado']) {
      expect(isDefaultMemo(text), text).toBe(false)
    }
    expect(writtenMemo('  Asado ')).toBe('Asado')
    expect(writtenMemo('Transferencia SINP')).toBeUndefined()
    expect(writtenMemo(undefined)).toBeUndefined()
  })
})

describe('leading defaults', () => {
  it('strips a default and its cut forms from the front, whatever the spelling and separator', () => {
    for (const text of [
      'Transferencia SINPE Movil - Pizza',
      'Transferencia SINPE: Pizza',
      'Transferencia SINP Pizza',
      'Transferencia SIN/Pizza',
      'TRANSFERENCIA SINPE MÓVIL Pizza',
      'SINPE MOVIL Pizza',
      'SINPEMOVIL-Pizza',
      'SINPE-Móvil: Pizza',
      'Sinpe Pizza',
      'Sin descripción Pizza',
      'Transferencia SINPE SINPE MOVIL - Pizza',
    ]) {
      expect(writtenMemo(text), text).toBe('Pizza')
    }
  })

  it('treats a default with nothing after it as no memo', () => {
    expect(writtenMemo('Transferencia SINPE -')).toBeUndefined()
    expect(writtenMemo('SINPEMOVIL: Pago')).toBeUndefined()
    expect(stripDefault('Transferencia SINPE Movil')).toBe('')
  })

  it('never returns a memo that starts with a fragment of a default', () => {
    const fragment = /^(?:transferencia\s+s|sinpe|sin\s+d)/i
    for (const text of ['Transferencia SINPE Movil Sinpe - Pizza', 'SINPE SIN DESC Pizza', 'Sin d: Pizza']) {
      expect(writtenMemo(text), text).not.toMatch(fragment)
    }
  })
})
