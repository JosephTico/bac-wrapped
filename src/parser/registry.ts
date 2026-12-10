import { BANK_NAMES, type BankId } from '../domain/types'
import { bacAccount } from './bac-account'
import { bacCard } from './bac-card'
import { davibankCard } from './davibank'
import { davivienda } from './davivienda'
import { bcrAccount } from './bcr'
import { bnAccount } from './bn'
import { credisimanCard } from './credisiman'
import { promericaCard } from './promerica'
import type { StatementFormat } from './format'

/**
 * Every statement format, asked in this order; the first whose `detect`
 * accepts the lines parses them. Adding a bank: one module exporting a
 * `StatementFormat`, one line here.
 */
export const FORMATS: readonly StatementFormat[] = [bacCard, bacAccount, bcrAccount, promericaCard, davibankCard, davivienda, bnAccount, credisimanCard]

/** Banks with at least one format, in display order. */
export const SUPPORTED_BANKS: readonly BankId[] = (Object.keys(BANK_NAMES) as BankId[]).filter((bank) =>
  FORMATS.some((format) => format.bank === bank),
)
