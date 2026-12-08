import { formatCount, plural } from '../../format'
import type { WrappedData } from '../../insights/types'

export const TEASER = 'Con todo el cariño del mundo, aquí van unas cuantas verdades.'

/** Board colours, in the order they cycle. */
const TONES = ['cream', 'fluor', 'plum'] as const

export interface Board {
  text: string
  tone: (typeof TONES)[number]
  /** The last board: the forecast, with next year's sticker. */
  forecast: boolean
}

/** The first three built-in observations whose condition holds. */
function builtIn(data: WrappedData): string[] {
  const { weekdays, categories, subscriptions, extremes, sinpe, merchants, totals } = data
  const top = categories?.[0]
  const regular = merchants?.byVisits[0]
  const all = [
    weekdays && weekdays.weekendShare >= 0.4 && 'Los fines de semana tu tarjeta no descansa.',
    top && (top.id === 'delivery' || top.id === 'restaurants') && `Cocinar, lo que se dice cocinar, poco. ${top.label} fue tu categoría número uno.`,
    subscriptions && subscriptions.list.length >= 4 && '¿De verdad usás todas tus suscripciones?',
    extremes && extremes.quietStreak.days >= 5 && `${plural(extremes.quietStreak.days, 'día seguido', 'días seguidos')} sin comprar nada. Sí se puede.`,
    sinpe && sinpe.blankShare >= 0.5 && 'Mandás SINPE sin decir ni hola.',
    regular && regular.count >= 24 && `En ${regular.name} ya deberían saludarte por nombre.`,
    totals.merchants >= 30 && `Compraste en ${formatCount(totals.merchants)} comercios. La fidelidad no es lo tuyo.`,
  ]
  return all.filter((line): line is string => typeof line === 'string').slice(0, 3)
}

export function observations(data: WrappedData): string[] {
  const written = data.narrative?.observations
  return written && written.length > 0 ? written : builtIn(data)
}

export function forecast(data: WrappedData): string {
  if (data.narrative?.forecast) return data.narrative.forecast
  const regular = data.merchants?.byVisits[0]
  return regular ? `${regular.name} te espera. Otra vez.` : 'Más SINPE, mismas ganas.'
}

/** Every board in the order it lands: the observations, then the forecast. */
export function boards(data: WrappedData): Board[] {
  const texts = [...observations(data), forecast(data)]
  return texts.map((text, index) => ({ text, tone: TONES[index % TONES.length], forecast: index === texts.length - 1 }))
}

export function counter(position: number, total: number): string {
  return `${formatCount(position)} de ${formatCount(total)}`
}

export function describe(data: WrappedData): string {
  return `Observaciones: ${observations(data).join(' ')} Para ${data.year + 1}: ${forecast(data)}`
}
