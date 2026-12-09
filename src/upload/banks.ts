import { BANK_NAMES, type BankId } from '../domain/types'

const list = new Intl.ListFormat('es-CR', { type: 'conjunction' })

/** `Funciona con BAC, BCR y Promerica.` */
export function supportedLine(banks: readonly BankId[]): string {
  return `Funciona con ${list.format(banks.map((bank) => BANK_NAMES[bank]))}.`
}
