import type { BankId, ParsedStatement } from '../domain/types'
import type { TextLine } from './extract'

/**
 * One bank's statement layout for one product family. A module per format
 * exports one of these; `registry.ts` lists them.
 */
export interface StatementFormat {
  bank: BankId
  /**
   * True when the lines are this format. Cheap and strict: look for the
   * bank's own name or legal id and a heading only this layout prints, so two
   * formats never both claim a file. Must not throw.
   */
  detect(lines: TextLine[]): boolean
  /**
   * True when one page (its lines, as `extractLines` gives them) is the first
   * page of a statement of this format: a block printed once per PDF the bank
   * sends, never on a later page. Splits a file in which several statements
   * were merged. Stricter than `detect`, which may look at every page.
   */
  firstPage(page: TextLine[]): boolean
  /**
   * Reads the lines into statements whose `bank` matches this format: one
   * statement per product family the file holds (a consolidated statement with
   * a card and accounts returns one card statement and one account statement),
   * each with its own `kind`. Throws when a field the format always prints is missing; the
   * caller reports that as an unrecognised file. Every total, balance or count
   * the statement prints goes into `controls`.
   */
  parse(lines: TextLine[], fileName: string): ParsedStatement[]
}
