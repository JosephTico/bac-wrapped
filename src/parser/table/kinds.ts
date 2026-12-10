import type { ExtractedKind } from '../../ai/extract-contract'
import { isOrganisation, plainText } from '../../domain/counterparty'
import { writtenMemo } from '../../domain/memos'
import type { ProductKind, Transaction, TransactionKind } from '../../domain/types'
import { purchaseSectionKind } from '../card-rows'
import { feeConcept, isBankCharge, plain } from '../fees'
import { interestConcept } from '../interest'
import { clean } from '../text'

type Direction = Transaction['direction']

/** Salary words, as the account parsers match them on a credit. */
const PAYROLL = /QUINCENA|SALARIO|PLANILLA|NOMINA|AGUINALDO/
/** SINPE Móvil in its spellings: `SINPE MOVIL`, `SINPE_Móvil` (underscores are word characters, hence no `\b`), `SINPEMOVIL`, `SINPE-MOVIL`. */
const SINPE_MOVIL = /(?<![A-Z0-9])SINPE[\s_-]*MOVIL(?![A-Z0-9])/
/**
 * Transfer prefixes the parsers know: BAC's `TEF`, `DTR`, `SINPE-PIN`, `CD SINPE`;
 * Davivienda's `DR/CR LINEA SINPE` and `LINEA-TRF`; BCR's transfer types; the plain words.
 */
const TRANSFER = /^(?:TEF\b|DTR\b|SINPE-PIN\b|CD SINPE\b|DR\/CR LINEA SINPE\b|LINEA-TRF\b|CTR\b|TRF\b|TRANSF\w*|TRASPASO\b)|\bTRANSFERENCIA\b|\bSINPE\b/
/** A payment to a card leaving an account: BAC's `PAGO <masked card>`, BCR's `PAGO ... TARJETA`, Davivienda's `PAGO TARJETA CRED`. */
const CARD_PAYMENT_OUT = /^PAGO:? (?=\d{4,6}[*Xx•·]+\d{4,5}$)|^PAGO\b.*\b(?:TARJETA|TC|T\.C\.)\b/
/** A payment received on a card. */
const CARD_PAYMENT_IN = /\bPAGO\b|\bABONO\b|\bSU PAGO\b|\bGRACIAS\b/
/** Promerica's and Credisiman's points payments, BAC's `PAGO RED PUNTOS`. */
const POINTS = /\bPUNTOS\b|\bREDENCI|\bCANJE\b/
const INTEREST = /^INTS?\b.*\bGANADOS\b|^INTERES|\bINTERESES\b/
const CASH = /\bRETIRO\b.*\b(?:ATM|CAJERO)\b|^RETIRO\b|^RET\. S\/TARJETA\b|\bADELANTO DE EFECTIVO\b|\bAVANCE DE EFECTIVO\b/
/** BCR's account purchases: `COMPRAS EN COMERCIOS`; a debit-card purchase other banks word as such. */
const PURCHASE = /^COMPRAS? EN COMERCIOS\b|^COMPRA\b|\bCOMPRA POS\b|^POS\b/
/** BN's debit-card purchase: `<dd-mm-yy> <merchant and city> <country>`. */
const DATED_PURCHASE = /^\d{2}-\d{2}-\d{2}\s+\S.*\s[A-Z]{2}$/
/** Card charges that are not purchases: the words of a card's other-charges and collection sections. */
const CARD_FEE = /^COMISION|^CARGO (?:POR|DE)\b|\bMEMBRESIA\b|\bANUALIDAD\b|\bCUOTA ANUAL\b|\bCARGO ANUAL\b|\bREPOSICION\b|\bGESTION DE COBRO\b|\bCOBRO ADMINISTRATIVO\b|\bGASTOS? DE COBRANZA\b/
/** A card's voluntary products (insurance, assistance plans): neither spending nor a charge, so `other`. */
const VOLUNTARY = /\bSEGURO\b|\bPOLIZA\b|\bASISTENCIA\b/
/** A card's IVA line; on an account IVA on a commission is a fee. */
const TAX = /^IVA\b|^I\.V\.A\b|\bIMPUESTO\b/
/**
 * BN's `<origin>/<text>`: the bank's own rows when the origin is `BNCR`, else a
 * transfer with the named party; a phone number closing the text makes it SINPE Móvil.
 */
const SLASHED = /^([^/]*[A-Z]{2}[^/]*?)\s*\/\s*(.*)$/
const BN_PHONE = /\s[24-8]\d{7}$/

/**
 * The kind the shared rules give a row, from the wording the seven parsers
 * recognise; undefined when nothing does (the AI's example kinds may then
 * complete it, and `fallbackKind` after that). Account rows follow the account
 * parsers' order (SINPE Móvil before transfers, charges before payroll); card
 * rows have no sections in a list, so a credit is a payment, a points payment
 * or a refund, and a debit is interest, a tax, a charge, cash or a purchase.
 */
export function ruleKind(description: string, direction: Direction, product: ProductKind): TransactionKind | undefined {
  const text = clean(plain(description))
  if (product === 'credit-card') {
    // `purchaseSectionKind` tells the bank's own savings plan and its rewards from a purchase or a refund.
    const section = purchaseSectionKind(description, direction === 'in' ? -1 : 1)
    if (direction === 'in') {
      if (POINTS.test(text)) return 'points-redemption'
      if (CARD_PAYMENT_IN.test(text)) return 'card-payment'
      if (INTEREST.test(text)) return 'interest'
      return section === 'refund' ? undefined : section
    }
    if (TAX.test(text)) return 'tax'
    if (INTEREST.test(text)) return 'interest'
    if (CARD_FEE.test(text)) return 'fee'
    if (CASH.test(text)) return 'cash-withdrawal'
    if (VOLUNTARY.test(text)) return 'other'
    return section === 'purchase' ? undefined : section
  }
  if (SINPE_MOVIL.test(text)) return 'sinpe-movil'
  if (INTEREST.test(text)) return 'interest'
  if (PURCHASE.test(text) || DATED_PURCHASE.test(text)) return direction === 'out' ? 'purchase' : 'refund'
  if (isBankCharge(description)) return 'fee'
  if (CASH.test(text)) return 'cash-withdrawal'
  if (direction === 'out' && CARD_PAYMENT_OUT.test(text)) return 'card-payment'
  if (direction === 'in' && PAYROLL.test(text)) return 'payroll'
  const slashed = SLASHED.exec(text)
  if (slashed) {
    const rest = slashed[2]
    if (BN_PHONE.test(` ${rest}`)) return 'sinpe-movil'
    if (slashed[1] !== 'BNCR') return 'transfer'
    if (/^CARGO\b/.test(rest) || isBankCharge(rest)) return 'fee'
  }
  if (TRANSFER.test(text)) return 'transfer'
  return undefined
}

/**
 * The direction a row's wording implies on its own, when it does: on an
 * account a charge, a card payment, a withdrawal, a purchase or `TEF A:` leave
 * and a salary, earned interest or `TEF DE:` arrive; on a card a payment or a
 * points payment arrives and interest, a tax or a charge is owed. Used to
 * verify a structure's sign against every row, the way dates are.
 */
export function wordedDirection(description: string, product: ProductKind): Direction | undefined {
  const text = clean(plain(description))
  if (product === 'credit-card') {
    if (POINTS.test(text) || CARD_PAYMENT_IN.test(text)) return 'in'
    return TAX.test(text) || INTEREST.test(text) || CARD_FEE.test(text) ? 'out' : undefined
  }
  if (/^TEF DE\b|^SINPE-PIN DE\b/.test(text) || PAYROLL.test(text) || /^INTS?\b.*\bGANADOS\b/.test(text)) return 'in'
  if (/^TEF A\b/.test(text) || isBankCharge(description) || CARD_PAYMENT_OUT.test(text) || CASH.test(text) || PURCHASE.test(text) || DATED_PURCHASE.test(text)) return 'out'
  return undefined
}

/**
 * What a row nothing recognises is (contract decision 4): `other` on an
 * account; on a card a purchase, or a refund when it is a credit.
 */
export function fallbackKind(product: ProductKind, direction: Direction): TransactionKind {
  if (product !== 'credit-card') return 'other'
  return direction === 'out' ? 'purchase' : 'refund'
}

/**
 * The AI's kind for an example, fitted to a row of the same shape that may
 * move the other way: purchase and refund follow the direction, payroll is
 * only a credit, and a card payment is a credit on a card and a debit on an
 * account. A transfer, a SINPE Móvil or a salary cannot happen on a credit
 * card, so there the example is not believed and the row keeps its fallback.
 */
export function fitKind(kind: ExtractedKind, direction: Direction, product: ProductKind): TransactionKind | undefined {
  if (kind === 'purchase' || kind === 'refund') return direction === 'out' ? 'purchase' : 'refund'
  if (product === 'credit-card' && (kind === 'transfer' || kind === 'sinpe-movil' || kind === 'payroll')) return undefined
  if (kind === 'payroll' && direction === 'out') return undefined
  if (kind === 'card-payment' && (direction === 'in') !== (product === 'credit-card')) return undefined
  return kind
}

/** A row's kind code against the codes the structure lists, case and accents aside. */
export function codeKind(code: string, codes: readonly { code: string; kind: ExtractedKind }[]): ExtractedKind | undefined {
  const key = plain(code).trim()
  return key ? codes.find((entry) => plain(entry.code).trim() === key)?.kind : undefined
}

/** Incoming transfer prefixes followed by the sender's name (BAC). */
const SENDER_PREFIX = /^(?:TEF DE\s*:|SINPE-PIN DE\s*:|DTR SINPE\b|CD SINPE\b)\s*/i
/** The structural prefix of a transfer or SINPE Móvil row, before its free text. */
const MEMO_PREFIX = /^(?:SINPE[\s_-]*M[OÓ]VIL|TEF (?:A|DE)\s*:|DTR(?: SINPE)?:?|SINPE-PIN(?: DE)?:?|CD SINPE|TRANSFERENCIA(?: SINPE)?)[\s_:-]*/i
/** Transfer types BCR prints before ` - <memo>`, and BN's own origin `BNCR`; anything else before the dash or slash is the other party. */
const TRANSFER_TYPE = /^(?:DTR|CTR|DEP|TRF|TRANSF\w*|TRANSFERENCIA|TEF|SINPE|DEBITO|CREDITO|BNCR)\b/

type Parts = Pick<Transaction, 'detail' | 'counterparty' | 'feeConcept' | 'interestConcept'>

/**
 * What a row's wording gives besides its kind, with the parsers' helpers:
 * a fee's concept, a card interest line's concept, and for transfers, SINPE
 * Móvil and payroll the memo a person wrote and the other party when the row
 * names it in a shape a parser knows (`TEF DE: <name>`, `<name> - <memo>`,
 * `<name>/<memo>`).
 */
export function rowParts(description: string, kind: TransactionKind, product: ProductKind): Parts {
  if (kind === 'fee') return { feeConcept: feeConcept(description) }
  if (kind === 'interest') return product === 'credit-card' ? { interestConcept: interestConcept(description) } : {}
  if (kind !== 'transfer' && kind !== 'sinpe-movil' && kind !== 'payroll') return {}
  const parts: Parts = {}
  let memo: string | undefined
  if (SENDER_PREFIX.test(description)) {
    const name = plainText(description.replace(SENDER_PREFIX, '')).replace(/\s+\d+$/, '')
    if (/[A-Z]{2}/.test(name)) parts.counterparty = { name, organisation: isOrganisation(name) }
  } else {
    const split = /^([^/]+?)\s*(?: - |\/)\s*(.*)$/.exec(description)
    const named = split && !TRANSFER_TYPE.test(plainText(split[1])) && !MEMO_PREFIX.test(split[1]) && /[A-Za-z]{2}/.test(split[1])
    if (split && named) {
      const name = plainText(split[1])
      parts.counterparty = { name, organisation: isOrganisation(name) }
    }
    if (split && (named || plainText(split[1]) === 'BNCR')) {
      // BN closes the memo with the phone of a SINPE Móvil or the account of a transfer.
      memo = split[2].replace(BN_PHONE, '').replace(/\s+\d{6,}-?$/, '')
    } else if (MEMO_PREFIX.test(description)) memo = description.replace(MEMO_PREFIX, '')
  }
  const detail = memo === undefined ? undefined : writtenMemo(clean(memo.replace(/_/g, ' ').replace(/[*_\s]+$/, '')))
  if (detail) parts.detail = detail
  return parts
}
