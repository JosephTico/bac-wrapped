import { BANK_NAMES, type BankId } from '../domain/types'

const list = new Intl.ListFormat('es-CR', { type: 'conjunction' })

/** `Probado con BAC, BCR y Promerica, aunque es compatible con cualquier banco.` */
export function supportedLine(banks: readonly BankId[]): string {
  return `Probado con ${list.format(banks.map((bank) => BANK_NAMES[bank]))}, aunque es compatible con cualquier banco.`
}
