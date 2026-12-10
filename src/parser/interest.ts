import type { InterestConcept } from '../domain/types'
import { plain } from './fees'

/**
 * Card interest lines as Costa Rican statements word them (the SUGEF layout
 * BAC, Promerica, Davibank, Davivienda and Credisiman share), matched upper case without accents. First match
 * wins: the reversals come before the lines they reverse.
 */
const CONCEPTS: [RegExp, InterestConcept][] = [
  [/^REVERSION (?:DE|POR) INTERESES CORRIENTES DEL PERIODO ANTERIOR/, 'provisional-reversal'],
  [/^REVERSION (?:DE|POR) INTERESES/, 'reversal'],
  [/CORRIENTES DEL PERIODO\b|DEL PERIODO ACTUAL/, 'provisional'],
  [/MORATORIOS/, 'late'],
  [/VENCIDOS/, 'overdue'],
  [/^MONTO (?:POR|DE) INTERESES (?:CORRIENTES|NO BONIFICABLES|OTRAS LINEAS)/, 'charged'],
]

export function interestConcept(description: string): InterestConcept {
  const text = plain(description)
  return CONCEPTS.find(([pattern]) => pattern.test(text))?.[1] ?? 'other'
}
