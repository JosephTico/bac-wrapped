/**
 * Shared contract between the statement parser and everything downstream.
 * Parsers produce these shapes; the insights engine consumes them.
 */

export type Currency = 'CRC' | 'USD'

export type ProductKind = 'credit-card' | 'bank-account'

export type CardBrand = 'VISA' | 'MASTERCARD' | 'AMEX'

export interface Account {
  /** `cc:<last 4 digits>` for cards, `bank:<IBAN without spaces>` for accounts. */
  id: string
  kind: ProductKind
  /** Masked label that is safe to render, e.g. `VISA ···1901` or `CR82 ···4370`. */
  label: string
  /** Credit cards only. */
  brand?: CardBrand
  /** Credit cards only, as printed: `CASH BACK PREMIUM`, `MILLAS PLUS CRED. INFINITE`. */
  loyaltyPlan?: string
  /** Bank accounts hold one currency; cards bill in both and leave this unset. */
  currency?: Currency
  /**
   * Bank accounts only: the 9-digit BAC account number embedded in the IBAN.
   * `TEF A : <number>` rows name counterparties by this number, so it is what
   * identifies a transfer between the holder's own accounts.
   */
  accountNumber?: string
  /** Credit cards only: last four digits of the account's principal card, the one in the statement's front table. */
  principalCard?: string
}

export type TransactionKind =
  /** Card purchase (section B). */
  | 'purchase'
  /** Negative purchase line or credit note that undoes a purchase. */
  | 'refund'
  /** Payment received on a card (section A), or `PAGO <card mask>` leaving a bank account. */
  | 'card-payment'
  /**
   * `PAGO RED PUNTOS …` in card section A: loyalty points redeemed as a credit
   * on the card. Money the person did not pay; counts toward `Total de pagos recibidos`.
   */
  | 'points-redemption'
  /** Interest charged on a card or earned on an account. Card rows carry `interestConcept`. */
  | 'interest'
  /**
   * Commissions, collection charges and other bank charges, including the IVA
   * a bank account is charged on a commission. Rows carry `feeConcept`.
   */
  | 'fee'
  /** IVA and other taxes billed next to a purchase (section D). */
  | 'tax'
  /** SINPE Móvil in either direction. */
  | 'sinpe-movil'
  /** TEF, DTR, SINPE-PIN, CD SINPE and other account-to-account transfers. */
  | 'transfer'
  /** `I Quincena`, `II Quincena`, `Salario` credits. */
  | 'payroll'
  /** `RET. S/TARJETA` and ATM withdrawals. */
  | 'cash-withdrawal'
  | 'other'

/** One movement, normalised across both statement families. */
export interface Transaction {
  /** Unique within a merged data set. */
  id: string
  accountId: string
  /** ISO `YYYY-MM-DD`. Statements print dates only, never a time of day. */
  date: string
  /** Description exactly as printed, trimmed, inner whitespace collapsed. */
  description: string
  /**
   * Free text with the structural prefix removed and underscores turned into
   * spaces: `SINPE MOVIL Entradas_Concierto__` becomes `Entradas Concierto`.
   * Unset when the row has no free text (`Sin_Descripcion` counts as none).
   */
  detail?: string
  /** Credit cards only: the `Lugar` column (city, phone number or merchant site). */
  place?: string
  /** Bank transfers only: counterparty account number when the row prints one. */
  counterpartyAccount?: string
  currency: Currency
  /** Always positive. `direction` says whether money left or entered the account. */
  amount: number
  direction: 'out' | 'in'
  kind: TransactionKind
  /** `N. Referencia` / `NO. REFERENCIA` as printed. Not unique. */
  reference?: string
  /** Credit cards only: last four digits of the card the row is printed under. */
  card?: string
  /**
   * Credit cards only: the cardholder printed beside that card, as printed
   * (`ANA /MORA`). Additional cards carry another person's name.
   */
  cardholder?: string
  /**
   * Card interest rows only (section C): which interest line printed it.
   * These rows are dated on their statement's cut date, so `date` orders them
   * by statement within an account.
   */
  interestConcept?: InterestConcept
  /** `fee` rows only: what the charge is for, read from its description. */
  feeConcept?: FeeConcept
}

/**
 * Card section C lines:
 * - `provisional`: `… corrientes del periodo actual`; the next statement reverses it when paid on time.
 * - `provisional-reversal`: `Reversión de intereses corrientes del periodo anterior`.
 * - `charged`: `… corrientes`, `… corrientes de periodos anteriores`, `… no bonificables`, `… otras líneas de financiamiento`.
 * - `late`: `… moratorios`. `overdue`: `… vencidos`.
 * - `reversal`: `Reversión de intereses por reversión de contracargos u otros`.
 */
export type InterestConcept = 'provisional' | 'provisional-reversal' | 'charged' | 'late' | 'overdue' | 'reversal' | 'other'

/** `min-balance`: below the daily minimum balance. `annual-fee`: annual or membership fee. `atm`: cash machine and other-network commissions. */
export type FeeConcept = 'min-balance' | 'annual-fee' | 'atm' | 'other'

/**
 * The loyalty block one card section prints beside its rates table (`Puntos:`, `Deducción por atraso:`, `Asignados:`).
 * The entry's cut date is its statement's `ParsedStatement.statementDate`; read entries in that order.
 */
export interface LoyaltyPeriod {
  accountId: string
  /** Plan as printed after `Puntos:`, e.g. `CASH BACK PREMIUM`, `MILLAS PLUS CRED. INFINITE`. */
  plan: string
  /**
   * Units available at the statement's cut, printed as `Asignados`, in the plan's own unit
   * (points, miles or colones of cash back). A running balance, not the period's earnings:
   * it holds or grows month to month and drops after `points-redemption` rows.
   */
  balance: number
  /**
   * `Deducción por atraso`: units withheld for paying late. Whether BAC prints it per period
   * or as a running total is unknown: every statement in the real sample prints 0.00.
   */
  lateDeduction: number
}

/** One person whose name is printed on a card, across the loaded statements. */
export interface Cardholder {
  /** Stable key: the printed name upper-cased, with the slash and repeated spaces collapsed. */
  key: string
  /** Display name in title case without the slash: `Ana Mora`. */
  name: string
  /** Last four digits of every card printed under this name. */
  cards: string[]
  /** True when one of those cards is the principal card of an account. */
  principal: boolean
  /** Card purchases under this name. */
  purchases: number
}

/**
 * A total printed on the statement next to the sum the parser read for the
 * same rows. `expected !== actual` means rows were missed or misread.
 */
export interface ControlTotal {
  accountId: string
  label: 'purchases' | 'payments' | 'debits' | 'credits'
  currency: Currency
  expected: number
  actual: number
}

export interface ParsedStatement {
  fileName: string
  kind: ProductKind
  /** Cut date for cards, last day of the period for accounts. ISO `YYYY-MM-DD`. */
  statementDate: string
  /** First day covered, when the statement prints it. ISO `YYYY-MM-DD`. */
  periodStart?: string
  /** Account holder as printed, e.g. `ANA MORA SOLIS`. */
  holderName?: string
  accounts: Account[]
  transactions: Transaction[]
  controls: ControlTotal[]
  /**
   * Card statements: one entry per card section that prints a loyalty block.
   * Sum per `accountId` over `StatementSet.statements` for the year; redemptions
   * are the `points-redemption` rows.
   */
  loyalty?: LoyaltyPeriod[]
}

export type StatementErrorCode =
  /** The bytes are not a PDF. */
  | 'not-pdf'
  /** The PDF needs a password to open. */
  | 'password-protected'
  /** A PDF with a text layer that is not a BAC card or account statement. */
  | 'unrecognized'
  /** A scanned or image-only PDF. */
  | 'no-text'

export class StatementError extends Error {
  readonly code: StatementErrorCode
  readonly fileName: string

  constructor(code: StatementErrorCode, fileName: string) {
    super(`${code}: ${fileName}`)
    this.name = 'StatementError'
    this.code = code
    this.fileName = fileName
  }
}

/** Every statement the user loaded, de-duplicated and ready for insights. */
export interface StatementSet {
  statements: ParsedStatement[]
  accounts: Account[]
  transactions: Transaction[]
}
