/**
 * Shared contract between the statement parser and everything downstream.
 * Parsers produce these shapes; the insights engine consumes them.
 */

export type Currency = 'CRC' | 'USD'

export type ProductKind = 'credit-card' | 'bank-account'

export type CardBrand = 'VISA' | 'MASTERCARD' | 'AMEX'

/**
 * Issuing bank of a statement. `other`: a bank the app has no parser for,
 * read with AI; its name is `ParsedStatement.bankName`.
 */
export type BankId = 'bac' | 'bcr' | 'promerica' | 'davibank' | 'davivienda' | 'bn' | 'credisiman' | 'other'

/** Name of each bank in prose (`Funciona con BAC, BCR y Banco Nacional.`). For `other`, prefer the statement's `bankName`. */
export const BANK_NAMES: Record<BankId, string> = {
  bac: 'BAC',
  bcr: 'BCR',
  promerica: 'Promerica',
  davibank: 'Davibank',
  davivienda: 'Davivienda',
  bn: 'Banco Nacional',
  credisiman: 'Credisiman',
  other: 'Otro banco',
}

/** Short label of each bank for the page's wordmark; equal to the name except where the name is long. */
export const BANK_MARKS: Record<BankId, string> = {
  bac: 'BAC',
  bcr: 'BCR',
  promerica: 'Promerica',
  davibank: 'Davibank',
  davivienda: 'Davivienda',
  bn: 'BN',
  credisiman: 'Credisiman',
  other: 'Otro banco',
}

export interface Account {
  /**
   * BAC: `cc:<last 4 digits of the account number>` for cards, `bank:<IBAN without spaces>` for accounts.
   * Other banks: `cc:<bank>:<last 4>` for cards (four digits are not unique across banks),
   * `bank:<IBAN without spaces>` for accounts.
   */
  id: string
  kind: ProductKind
  /** Masked label that is safe to render, e.g. `VISA ···1234` or `CR05 ···6780`. */
  label: string
  /** Credit cards only. */
  brand?: CardBrand
  /** Credit cards only, as printed: `CASH BACK PREMIUM`, `MILLAS PLUS CRED. INFINITE`. */
  loyaltyPlan?: string
  /** Bank accounts hold one currency; cards bill in both and leave this unset. */
  currency?: Currency
  /**
   * Bank accounts only: the bank's own account number embedded in the IBAN
   * (9 digits at BAC). Transfer rows name counterparties by this number, so it
   * is what identifies a transfer between the holder's own accounts.
   */
  accountNumber?: string
  /** Credit cards only: last four digits of the account's principal card, the one in the statement's front table. */
  principalCard?: string
}

export type TransactionKind =
  /**
   * Card purchase, or a debit-card purchase printed on a bank account statement
   * (`description` is then the merchant descriptor without the bank's wrapper, `card` the card's last digits).
   */
  | 'purchase'
  /** Negative purchase line or credit note that undoes a purchase. */
  | 'refund'
  /** Payment received on a card (section A), or `PAGO <card mask>` leaving a bank account. */
  | 'card-payment'
  /**
   * A reward the bank credits to a card, not money the person paid nor a
   * merchant's refund: loyalty points redeemed (`PAGO RED PUNTOS …`, counted in
   * `Total de pagos recibidos`) or a cash-back or promotional credit printed
   * among the purchases (counted in the purchases total).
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
  /** Account-to-account transfers (BAC: TEF, DTR, SINPE-PIN, CD SINPE). Incoming ones carry `counterparty` when the row names the sender. */
  | 'transfer'
  /** Salary credits (`Quincena`, `Salario`, `Planilla`, `Aguinaldo`…). */
  | 'payroll'
  /** ATM and cash-desk withdrawals. */
  | 'cash-withdrawal'
  /**
   * Anything else, including a card's voluntary products (insurance) and
   * charges that move money to the bank's own savings plan: neither spending
   * nor a transfer to a person.
   */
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
  /** The `Lugar` column of a card row, or the place a bank statement prints beside a debit-card purchase. */
  place?: string
  /** Bank transfers only: counterparty account number when the row prints one. */
  counterpartyAccount?: string
  /**
   * Who sent or received a transfer, when the row names them. The parser reads
   * the bank's own format, so consumers never parse `description`.
   */
  counterparty?: Counterparty
  currency: Currency
  /** Always positive. `direction` says whether money left or entered the account. */
  amount: number
  direction: 'out' | 'in'
  kind: TransactionKind
  /** Reference number as printed (`N. Referencia`, `NO. REFERENCIA`, `Documento`). Not unique. */
  reference?: string
  /** Last four digits of the card a row is printed under: credit card rows, and debit-card purchases on accounts. */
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

/** A transfer's other party as the statement names it. */
export interface Counterparty {
  /**
   * Upper-case ASCII, single spaces, with any word the bank's column cut short
   * dropped (`ANA MORA SO` → `ANA MORA`). Never an account number.
   */
  name: string
  /** A company, an association or an institution rather than a person. */
  organisation: boolean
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
 * same rows. `expected !== actual` means rows were missed or misread; such a
 * statement must be reported to the person, not silently accepted.
 * `balance`: the printed closing balance against the printed opening balance
 * plus the credits read minus the debits read. `interest` and `charges`: a
 * card's printed interest total, and its other charges, voluntary products and
 * collection charges together, against the section rows. Statements read with AI add
 * `dates` (expected: the rows; actual: the rows dated inside the period) and
 * `rows` (expected: 0; actual: rows or totals the server had to drop). A
 * statement of a merged PDF next to a part no parser read adds `pages`
 * (expected: 0; actual: the unread parts beside it), since it may have lost a page to that part.
 * A list of transactions whose sign convention rests on the AI's answer alone
 * (no balance column, too few worded rows, and an account or a short card list)
 * adds `direction` (expected: 0; actual: 1) on each of its statements.
 */
export interface ControlTotal {
  accountId: string
  label: 'purchases' | 'payments' | 'interest' | 'charges' | 'debits' | 'credits' | 'balance' | 'dates' | 'rows' | 'pages' | 'direction'
  currency: Currency
  expected: number
  actual: number
}

export interface ParsedStatement {
  fileName: string
  bank: BankId
  /**
   * The issuing bank's name as the statement prints it. Set on every statement
   * read with AI (the only name an `other` bank has); parsers leave it unset.
   */
  bankName?: string
  /** True when the statement was read with AI (compatibility mode) rather than by a parser. */
  readWithAi?: boolean
  /**
   * `table`: one calendar month of a list of transactions (CSV or spreadsheet),
   * read on the device with a structure the AI gave; `readWithAi` is then true too.
   * Unset for a statement document (PDF or image).
   */
  source?: 'table'
  /**
   * Set on every statement that came from a PDF holding several statements:
   * how many parts the file was split into and how many of those no parser or
   * reading could read (their statements are missing from the result).
   */
  mergedFile?: { parts: number; unread: number }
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
  /** Neither a PDF nor an image the page accepts. */
  | 'not-pdf'
  /** The PDF needs a password to open. */
  | 'password-protected'
  /** A PDF with a text layer that no supported bank's format recognises. Readable with AI: `compat === 'text'`. */
  | 'unrecognized'
  /** A scanned or image-only PDF. Readable with AI: `compat === 'images'`. */
  | 'no-text'
  /** An image file (JPEG, PNG, WebP). Only readable with AI: `compat === 'images'`. */
  | 'image'
  /** A list of transactions (CSV, Excel, or a text export). Only readable with AI: `compat === 'table'`. */
  | 'table'

/** How compatibility mode would read a file: its text layer, images of its pages, or a list's sample. */
export type CompatWay = 'text' | 'images' | 'table'

export class StatementError extends Error {
  readonly code: StatementErrorCode
  readonly fileName: string
  /** Set when the file can be read with AI, and by which way. */
  readonly compat?: CompatWay

  constructor(code: StatementErrorCode, fileName: string, compat?: CompatWay) {
    super(`${code}: ${fileName}`)
    this.name = 'StatementError'
    this.code = code
    this.fileName = fileName
    if (compat) this.compat = compat
  }
}

/** Why reading a file with AI failed; each code is worded by the page. */
export type AiReadErrorCode =
  /** The answer says the file is not a bank or card statement, or it holds no rows and no balances. */
  | 'not-a-statement'
  /** Larger than the endpoint accepts. */
  | 'too-large'
  /** More pages than the endpoint accepts (`AI_MAX_PAGES`). */
  | 'too-many-pages'
  /** Too many readings from this address for now. */
  | 'rate-limited'
  /** The endpoint or the model did not answer. */
  | 'unavailable'
  /** The browser cannot decode the image or render the PDF's pages. */
  | 'unreadable-image'
  /** The PDF needs a password to open. */
  | 'password-protected'
  /** The answer did not fit even in its compact form: the file is too long for one reading. */
  | 'too-long'
  /** A CSV or spreadsheet that holds no list of transactions. */
  | 'not-a-list'
  /** A CSV or spreadsheet the device cannot open or decode. */
  | 'unreadable-file'

export class AiReadError extends Error {
  readonly code: AiReadErrorCode
  readonly fileName: string

  constructor(code: AiReadErrorCode, fileName: string) {
    super(`${code}: ${fileName}`)
    this.name = 'AiReadError'
    this.code = code
    this.fileName = fileName
  }
}

/** Progress of `readWithAi`, in order; `second-reading` only when the first reading fails a check. */
export type AiReadStage = 'preparing' | 'first-reading' | 'checking' | 'second-reading' | 'done'

/** Every statement the user loaded, de-duplicated and ready for insights. */
export interface StatementSet {
  statements: ParsedStatement[]
  accounts: Account[]
  transactions: Transaction[]
}
