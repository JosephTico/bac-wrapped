import { plural } from '../../format'
import type { WrappedData } from '../../insights/types'

export const HINT = 'Tocá para empezar'

export function blockLines(data: WrappedData): [string, string, string] {
  return ['TU AÑO', 'EN PLATA', String(data.year)]
}

/** The line under the year. The route is one of the few places the theme shows in the words. */
export function line(data: WrappedData): string {
  return data.firstName ? `${data.firstName}, esta es tu ruta.` : 'Esta es tu ruta.'
}

/** How much was read: `12 estados de cuenta · 12 meses`. */
function coverage(data: WrappedData, joiner: string): string {
  const { statements, months } = data.coverage
  return `${plural(statements, 'estado de cuenta', 'estados de cuenta')}${joiner}${plural(months, 'mes', 'meses')}`
}

export function tag(data: WrappedData): string {
  return coverage(data, ' · ')
}

export function describe(data: WrappedData): string {
  const opening = data.firstName ? `${data.firstName}, este es tu año en plata` : 'Este es tu año en plata'
  return `BAC Wrapped ${data.year}. ${opening}. Se armó con ${coverage(data, ' de ')}.`
}
