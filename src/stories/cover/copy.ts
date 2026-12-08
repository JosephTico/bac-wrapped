import { formatCount } from '../../format'
import type { WrappedData } from '../../insights/types'
import { teaserText } from '../kit'

export const HINT = 'Tocá para empezar'

export function blockLines(data: WrappedData): [string, string, string] {
  return ['TU AÑO', 'EN PLATA', String(data.year)]
}

export function line(data: WrappedData): string {
  return teaserText(data, 'cover', data.firstName ? `${data.firstName}, esta es tu ruta.` : 'Esta es tu ruta.')
}

export function tag(data: WrappedData): string {
  return `${formatCount(data.coverage.statements)} estados de cuenta · ${formatCount(data.coverage.months)} meses`
}

export function describe(data: WrappedData): string {
  const { statements, months } = data.coverage
  const opening = data.firstName ? `${data.firstName}, tu año en plata` : 'Tu año en plata'
  return `BAC Wrapped ${data.year}. ${opening}, con ${formatCount(statements)} estados de cuenta de ${formatCount(months)} meses.`
}
