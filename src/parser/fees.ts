import type { FeeConcept } from '../domain/types'

/** Upper case without accents, so `Comisión` and `COMISION` read alike. */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
}

/**
 * Charge names from BAC's account fee schedule and debit card brochure:
 * anualidad, membresía, inactividad, mantenimiento, saldo mínimo,
 * retiros en cajeros / otras redes / redes del exterior, reimpresión de
 * estado de cuenta o PIN, certificación, reposición de tarjeta.
 */
const CHARGE_WORDS = String.raw`ANUALIDAD|MEMBRESIA|CUOTA ANUAL|INACTIVIDAD|MANTENIMIENTO|SALDO MINIMO|INCUMPLIMIENTO|RETIRO|CAJERO|ATM|OTRAS REDES|REDES DEL EXTERIOR|REIMPRESION|ESTADO DE CUENTA|CERTIFICACION|REPOSICION`

/**
 * A bank account debit that is a charge by the bank. `CARGO` and `COBRO`
 * count only when a charge word follows, so automatic payments to third
 * parties never match; `COMISION` and IVA on a commission always count.
 */
const BANK_CHARGE = new RegExp(
  String.raw`^(?:COMISION|COMIS\b|IVA\b|I\.V\.A\.|(?:CARGO|COBRO)\s+(?:(?:POR|DE)\s+)?(?:${CHARGE_WORDS})|POR SALDO INFERIOR AL MINIMO\b|(?:ANUALIDAD|MEMBRESIA|CUOTA ANUAL|CUOTA DE MANTENIMIENTO|MANTENIMIENTO DE CUENTA|INACTIVIDAD|REIMPRESION|CERTIFICACION)\b)`,
)

export function isBankCharge(description: string): boolean {
  return BANK_CHARGE.test(plain(description))
}

export function feeConcept(description: string): FeeConcept {
  const text = plain(description)
  if (/SALDO\s*MINIMO|SALDO INFERIOR AL MINIMO|INCUMPLIMIENTO/.test(text)) return 'min-balance'
  if (/ANUALIDAD|MEMBRESIA|CUOTA ANUAL|CARGO ANUAL/.test(text)) return 'annual-fee'
  if (/CAJERO|\bATM\b|RETIRO|OTRAS REDES|REDES DEL EXTERIOR/.test(text)) return 'atm'
  return 'other'
}
