import { formatCount, plural } from '../../format'
import type { WrappedData } from '../../insights/types'
import { ALL_SHOWN, sentences, type Shown } from '../../share/shown'

export const TEASER = 'Un par de cosas que notamos.'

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
  // The category shown as number one: `Otros`, what no category claimed, is not one.
  const top = categories?.find((category) => category.id !== 'other')
  const regular = merchants?.byVisits[0]
  const all = [
    weekdays && weekdays.weekendShare >= 0.4 && 'Los fines de semana comprás un montón.',
    top && (top.id === 'delivery' || top.id === 'restaurants') && 'Se nota que no cocinás mucho.',
    subscriptions && subscriptions.list.length >= 4 && '¿De verdad usás todas tus suscripciones?',
    extremes && extremes.quietStreak.days >= 5 && `Pasaste ${plural(extremes.quietStreak.days, 'día seguido', 'días seguidos')} sin comprar nada.`,
    sinpe && sinpe.blankShare >= 0.5 && 'Mandás SINPE sin decir ni hola.',
    regular && regular.count >= 24 && `En ${regular.name} ya deberían saludarte por nombre.`,
    totals.merchants >= 30 && 'Comprás en todo lado.',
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
  return regular ? `Seguro volvés a ${regular.name}.` : 'Seguro seguís mandando SINPE.'
}

/** Every board in the order it lands: the observations, then the forecast. */
export function boards(data: WrappedData): Board[] {
  const texts = [...observations(data), forecast(data)]
  return texts.map((text, index) => ({ text, tone: TONES[index % TONES.length], forecast: index === texts.length - 1 }))
}

/** The buttons that move the boards, for assistive technology. `Anterior` and `Siguiente` alone are the player's story arrows. */
export const MOVES = { group: 'Observaciones', previous: 'Observación anterior', next: 'Observación siguiente' } as const

/** What a screen reader hears when the person moves to a board. */
export function announce(position: number, total: number, text: string): string {
  return `Observación ${counter(position, total)}: ${text}`
}

export function counter(position: number, total: number): string {
  return `${formatCount(position)} de ${formatCount(total)}`
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  // Sentences somebody else wrote: one that names a hidden sum is left out whole.
  const said = observations(data).flatMap((text) => shown.prose(text) ?? [])
  const next = shown.prose(forecast(data))
  return sentences(said.length > 0 && `Observaciones: ${said.join(' ')}`, next !== null && `Para ${data.year + 1}: ${next}`)
}
