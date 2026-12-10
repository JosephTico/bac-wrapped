import { isOrganisation, plainText } from '../domain/counterparty'
import { writtenMemo } from '../domain/memos'
import type { Account, ControlTotal, Currency, ParsedStatement, Transaction } from '../domain/types'
import type { TextItem, TextLine } from './extract'
import { feeConcept, isBankCharge, plain } from './fees'
import type { StatementFormat } from './format'
import { clean, columnEdges, fromCents, isAmount, isoDate, nearestColumn, rightEdge, toCents } from './text'

/**
 * Banco de Costa Rica savings and current account statement (Microsoft
 * Reporting Services, `/BCREstadosDeCuenta\EstadoCuenta-…`): one account per
 * file, a header repeated on every page, rows
 * `Fecha Movimiento | Fecha Contable | Tarjeta | Documento | Concepto | Monto Débito | Monto Crédito`,
 * then `Débitos / Créditos:` totals and `Saldo Final`.
 */
export const bcrAccount: StatementFormat = {
  bank: 'bcr',
  detect: (lines) =>
    lines.some((line) => /BCREstadosDeCuenta|Impreso por: BCR\\/.test(line.text)) &&
    lines.some((line) => line.text.includes('Monto Débito') && line.text.includes('Monto Crédito')),
  // The opening balance prints once, over the first page's movements table.
  firstPage: (page) =>
    page.some((line) => line.text.startsWith('Saldo Anterior :')) &&
    page.some((line) => line.text.includes('Monto Débito') && line.text.includes('Monto Crédito')),
  parse: (lines, fileName) => [parseBcrLines(lines, fileName)],
}

/** `05/11/26` (day, month, two-digit year). */
const SHORT_DATE = /^(\d{2})\/(\d{2})\/(\d{2})$/
const LONG_DATE = /(\d{2})\/(\d{2})\/(\d{4})/g

function shortDate(text: string): string | undefined {
  const match = SHORT_DATE.exec(text)
  return match ? isoDate(2000 + Number(match[3]), Number(match[2]), Number(match[1])) : undefined
}

interface Block {
  account: Account
  opening?: number
  closing?: number
  printed?: { debits: number; credits: number }
  read: { debits: number; credits: number }
}

export function parseBcrLines(lines: TextLine[], fileName: string): ParsedStatement {
  const blocks: Block[] = []
  const transactions: Transaction[] = []
  let block: Block | undefined
  let holderName: string | undefined
  let periodStart: string | undefined
  let statementDate: string | undefined
  /** [débito, crédito] right edges, and the left edge of `Documento` (the card column ends before it). */
  let columns: number[] = []
  let documentX = 0
  let counter = 0

  for (const line of lines) {
    const first = line.items[0]
    if (first.text.startsWith('Sr (a)')) {
      holderName ??= clean(line.items.slice(1).map((item) => item.text).join(' '))
      continue
    }
    if (/^CR\d{20}$/.test(first.text)) {
      const iban = first.text
      block = blocks.find((known) => known.account.id === `bank:${iban}`)
      if (!block) {
        block = {
          account: { id: `bank:${iban}`, kind: 'bank-account', label: `${iban.slice(0, 4)} ···${iban.slice(-4)}` },
          read: { debits: 0, credits: 0 },
        }
        blocks.push(block)
      }
      continue
    }
    const period = [...line.text.matchAll(LONG_DATE)]
    if (period.length === 2 && line.text.includes(' al ')) {
      const [start, end] = period.map((match) => isoDate(Number(match[3]), Number(match[2]), Number(match[1])))
      periodStart ??= start
      statementDate ??= end
      continue
    }
    if (!block) continue
    // `001-0123456-7 COLONES`: the account number and its currency.
    const number = /^([\d-]+\s*-\s*\d)\s+(COLONES|D[OÓ]LARES)\b/.exec(line.text)
    if (number) {
      block.account.accountNumber ??= number[1].replace(/\D/g, '')
      block.account.currency ??= number[2] === 'COLONES' ? 'CRC' : 'USD'
      continue
    }
    if (line.text.startsWith('Saldo Anterior')) {
      const amount = line.items.find((item) => isAmount(item.text))
      if (amount) block.opening ??= toCents(amount.text)
      continue
    }
    if (line.text.startsWith('Saldo Final')) {
      const amount = line.items.find((item) => isAmount(item.text))
      if (amount) block.closing = toCents(amount.text)
      continue
    }
    if (line.text.includes('Monto Débito') && line.text.includes('Monto Crédito')) {
      columns = [...columnEdges(line, 'Monto Débito'), ...columnEdges(line, 'Monto Crédito')]
      documentX = line.items.find((item) => item.text === 'Documento')?.x ?? documentX
      continue
    }
    if (line.text.startsWith('Débitos / Créditos')) {
      const amounts = line.items.filter((item) => isAmount(item.text))
      const sums = { debits: 0, credits: 0 }
      for (const item of amounts) sums[nearestColumn(item, columns) === 0 ? 'debits' : 'credits'] += toCents(item.text)
      block.printed = sums
      continue
    }

    const date = shortDate(first.text)
    if (!date || columns.length !== 2 || !shortDate(line.items[1]?.text ?? '')) continue
    const amounts = line.items.slice(2).filter((item) => isAmount(item.text))
    if (amounts.length !== 1 || !block.account.currency) continue
    const middle = line.items.slice(2).filter((item) => item !== amounts[0])
    const cardItem = middle[0] && /^\d{4}$/.test(middle[0].text) && rightEdge(middle[0]) < documentX ? middle[0] : undefined
    const text = clean(middle.filter((item) => item !== cardItem).map((item) => item.text).join(' '))
    const [, reference, concept] = /^(\d+)\s+(.*)$/.exec(text) ?? [undefined, undefined, text]
    const cents = toCents(amounts[0].text)
    const direction = nearestColumn(amounts[0], columns) === 0 ? 'out' : 'in'
    block.read[direction === 'out' ? 'debits' : 'credits'] += Math.abs(cents)
    transactions.push({
      id: `t${++counter}`,
      accountId: block.account.id,
      date,
      currency: block.account.currency,
      amount: fromCents(Math.abs(cents)),
      direction,
      reference,
      ...describe(concept, direction, cardItem),
    })
  }

  if (!statementDate) throw new Error('BCR statement without a cut period')
  const controls: ControlTotal[] = []
  for (const { account, opening, closing, printed, read } of blocks) {
    const currency: Currency | undefined = account.currency
    if (!currency) continue
    if (printed) {
      controls.push(
        { accountId: account.id, label: 'debits', currency, expected: fromCents(printed.debits), actual: fromCents(read.debits) },
        { accountId: account.id, label: 'credits', currency, expected: fromCents(printed.credits), actual: fromCents(read.credits) },
      )
    }
    if (opening !== undefined && closing !== undefined) {
      controls.push({ accountId: account.id, label: 'balance', currency, expected: fromCents(closing), actual: fromCents(opening + read.credits - read.debits) })
    }
  }

  return {
    fileName,
    bank: 'bcr',
    kind: 'bank-account',
    statementDate,
    periodStart,
    holderName,
    accounts: blocks.map((entry) => entry.account),
    transactions,
    controls,
  }
}

type Described = Pick<Transaction, 'description' | 'kind' | 'detail' | 'card' | 'counterparty' | 'feeConcept'>

/** Transfer types BCR prints before ` - <memo>`; anything else before the dash is the other party's name. */
const TRANSFER_TYPE = /^(?:DTR|CTR|DEP|TRF|TRANSF\w*|TRANSFERENCIA|TEF|SINPE|DEBITO|CREDITO)\b/
const PAYROLL = /QUINCENA|SALARIO|PLANILLA|NOMINA|AGUINALDO/

/** Maps one BCR concept to a kind; the concept is `<what> - <detail>` for most rows. */
function describe(concept: string, direction: Transaction['direction'], cardItem: TextItem | undefined): Described {
  const text = plain(concept)
  const dash = concept.indexOf(' - ')
  const head = dash === -1 ? concept : concept.slice(0, dash)
  const tail = dash === -1 ? '' : concept.slice(dash + 3)

  // `COMPRAS EN COMERCIOS - <terminal> +002<COMERCIO>`: the merchant follows a `+` and a three-digit code.
  const purchase = /^COMPRAS? EN COMERCIOS\b.*?\+\d{3}\s*(.+)$/.exec(concept)
  if (purchase || /^COMPRAS? EN COMERCIOS\b/.test(text)) {
    return {
      description: clean(purchase?.[1] ?? tail),
      kind: direction === 'out' ? 'purchase' : 'refund',
      ...(cardItem ? { card: cardItem.text } : {}),
    }
  }
  if (/^INTS?\b.*\bGANADOS\b|^INTERESES\b/.test(text)) return { description: concept, kind: 'interest' }
  if (/\bRETIRO\b.*\b(?:ATM|CAJERO)\b|^RETIRO\b/.test(text)) return { description: concept, kind: 'cash-withdrawal', ...(cardItem ? { card: cardItem.text } : {}) }
  if (/\bSINPE MOVIL\b/.test(text)) return { description: concept, kind: 'sinpe-movil', detail: memo(tail) }
  if (/^PAGO\b.*\b(?:TARJETA|TC)\b/.test(text)) return { description: concept, kind: 'card-payment' }
  if (isBankCharge(concept)) return { description: concept, kind: 'fee', feeConcept: feeConcept(concept) }
  if (direction === 'in' && PAYROLL.test(text)) return { description: concept, kind: 'payroll', ...withParty(head) }
  if (dash !== -1) {
    return { description: concept, kind: 'transfer', detail: memo(tail), ...withParty(head) }
  }
  return { description: concept, kind: 'other', detail: memo(concept) }
}

/** The name before ` - `, unless it is a transfer type such as `DTR TIEMPOREAL SINPE`. */
function withParty(head: string): Pick<Transaction, 'counterparty'> {
  const name = plainText(head)
  if (TRANSFER_TYPE.test(name) || !/[A-Z]{2}/.test(name)) return {}
  return { counterparty: { name, organisation: isOrganisation(name) } }
}

/** Underscore padding becomes spaces; the bank's default texts count as no memo. */
function memo(text: string): string | undefined {
  return writtenMemo(clean(text.replace(/_/g, ' ')))
}
