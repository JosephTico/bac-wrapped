import { plural } from '../../format'
import type { WrappedData } from '../../insights/types'

export const HINT = 'Tocá para empezar'

/**
 * What the statements span, as the stories may call it: a year from ten
 * months up (a Wrapped made in December is short of one or two), a month for
 * one, and null in between, where neither word is true.
 */
export function span(months: number): 'año' | 'mes' | null {
  return months >= 10 ? 'año' : months === 1 ? 'mes' : null
}

export function blockLines(data: WrappedData): [string, string, string] {
  const { months } = data.coverage
  const word = span(months)
  return [word ? `TU ${word.toLocaleUpperCase('es')}` : `TUS ${months} MESES`, 'EN PLATA', String(data.year)]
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
  const { months } = data.coverage
  const word = span(months)
  const what = word ? `este es tu ${word} en plata` : `estos son tus ${months} meses en plata`
  const opening = data.firstName ? `${data.firstName}, ${what}` : `${what.charAt(0).toUpperCase()}${what.slice(1)}`
  return `BAC Wrapped ${data.year}. ${opening}. Se armó con ${coverage(data, ' de ')}.`
}
