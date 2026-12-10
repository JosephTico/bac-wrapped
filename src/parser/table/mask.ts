import { maskIdentifiers } from '../compat/text'
import { type Cell, cellText, looksLikeDate } from './cells'

/** A repeatable generator of numbers in [0, 1) (mulberry32): tests pass a seed, the page a random one. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A whole cell that is a number: sign, currency mark, separators and parentheses allowed. */
const NUMBER_CELL = /^[-+(]?\s*(?:[₡$¢]|US\$|CRC|USD|COL)?\s*[-+]?\d[\d.,' ]*\)?-?$/i
/** An amount inside text: a decimal part of one or two digits, thousands groups allowed (`1,234.56`, `15.000,00`). */
const AMOUNT_IN_TEXT = /(?<![\d.,])\d{1,3}(?:[.,]\d{3})*[.,]\d{1,2}(?![\d.,])|(?<![\d.,])\d+[.,]\d{2}(?![\d.,])/g
/** Whole-number cells of this many digits or more are amounts or references: neither leaves the device as is. */
const MIN_HIDDEN_DIGITS = 5
/** A card or account number the bank already masks in part, in any grouping (`4111-22XX-XXXX-1234`): only its last four digits stay. */
const MASKED_NUMBER = /(?<![\w·])[\dXx*•][\dXx*•\- ]{6,}\d{4}(?![\w])/g

/**
 * Every digit of a number replaced by a different random digit, separators,
 * sign and length kept, so no digit of the amount survives in its place. The
 * first digit is never zero, so the format reads the same: `-1,234.56`
 * becomes, say, `-7,081.92`.
 */
export function scrambleDigits(text: string, random: () => number): string {
  let lead = true
  return text.replace(/\d/g, (digit) => {
    const choices = [...'0123456789'].filter((candidate) => candidate !== digit && !(lead && candidate === '0'))
    lead = false
    return choices[Math.floor(random() * choices.length)]
  })
}

/**
 * One cell as it may leave the device (contract decision 2). Dates stay.
 * A number in an amount column, a number with a decimal part anywhere, and a
 * whole number of five to seven digits have every digit scrambled. Account,
 * card, identity and reference numbers (eight digits or more, alone or in
 * text) keep their last four digits, and e-mail addresses and phone numbers
 * are hidden (`maskIdentifiers`, the rule compatibility mode applies to a
 * statement's text); amounts written inside text are scrambled. Names and words stay.
 */
export function maskCell(cell: Cell, amountColumn: boolean, random: () => number): string {
  const text = cellText(cell)
  if (looksLikeDate(text)) return text
  const trimmed = text.trim()
  if (typeof cell === 'number' || NUMBER_CELL.test(trimmed)) {
    if (amountColumn || /[.,]\d{1,2}\)?-?$/.test(trimmed)) return scrambleDigits(text, random)
    const digits = trimmed.replace(/\D/g, '').length
    if (digits >= 8 && /^\d[\d -]*$/.test(trimmed)) return maskIdentifiers(trimmed).text
    return digits >= MIN_HIDDEN_DIGITS ? scrambleDigits(text, random) : text
  }
  return maskIdentifiers(text)
    .text.replace(MASKED_NUMBER, (number) => (number.replace(/[^\dXx*•]/g, '').length >= 8 ? `···${number.slice(-4)}` : number))
    .replace(AMOUNT_IN_TEXT, (amount) => scrambleDigits(amount, random))
}
