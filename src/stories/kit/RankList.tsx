import { devLongName } from './dev'
import { Marquee } from './Marquee'
import './rank-list.css'

/** One row of a ranked list, already formatted. */
export interface RankRow {
  key: string
  /** What the row starts with: its place (`6`) or, in a list of purchases, its date (`14 mar`). */
  lead: string
  name: string
  /** Formatted by `src/format`. */
  amount: string
  /** A second, quieter line under the name: `12 compras`. */
  detail?: string
}

export interface RankListProps {
  rows: readonly RankRow[]
  /** The list's name for assistive tech: `Los 100 comercios donde más gastaste`. */
  label: string
  /** The leads are the rows' places: the list already counts them, so they are not read twice. */
  numbered?: boolean
}

/**
 * A ranked list: lead, name, amount, in one grid for every row, so the names
 * start on one line and the amounts end on another whatever the list holds.
 * A name of any length never moves the amount: it is a `Marquee`, cut with
 * an ellipsis at rest and run by the clock of the expansion it is in.
 * Amounts are set in tabular figures. It is a real ordered list, and the
 * first content an expansion carries (`ExpandStory`, `ExpandNode`).
 *
 * ```tsx
 * <RankList numbered label="Los 43 comercios donde más gastaste" rows={ranking.map((m, i) => ({ key: m.key, lead: String(i + 1), name: m.name, amount: formatColones(m.totalCrc), detail: plural(m.count, 'compra', 'compras') }))} />
 * ```
 */
export function RankList({ rows, label, numbered = false }: RankListProps) {
  return (
    // `list-style: none` drops the list role in Safari: the role is said again.
    <ol className="kit-rank" role="list" aria-label={label}>
      {rows.map((row, index) => (
        <li key={row.key} className="kit-rank-row">
          <span className="kit-rank-lead" aria-hidden={numbered || undefined}>
            {row.lead}
          </span>
          <Marquee className="kit-rank-name">{devLongName(row.name, index)}</Marquee>
          <span className="kit-rank-amount">{row.amount}</span>
          {row.detail && <span className="kit-rank-detail">{row.detail}</span>}
        </li>
      ))}
    </ol>
  )
}
