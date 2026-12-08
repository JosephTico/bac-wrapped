import { formatCount } from '../../format'
import type { WrappedData } from '../../insights/types'

export function headline(data: WrappedData): string {
  return data.firstName ? `${data.firstName}, abramos tu ${data.year}` : `Abramos tu ${data.year}`
}

export function subline(data: WrappedData): string {
  return (
    data.narrative?.teasers.cover ??
    `${formatCount(data.coverage.months)} meses y ${formatCount(data.totals.movements)} movimientos, de ${formatCount(data.coverage.statements)} estados de cuenta.`
  )
}
