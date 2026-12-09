import type { Persona, WrappedData } from '../../insights/types'
import { ALL_SHOWN, sentences, type Shown } from '../../share/shown'
import type { StorySize } from '../kit'

export const TEASER = 'Ya sabemos cómo sos con la plata.'
/** The blind window on the storyboard grid: x 6–86, clear of the arc that joins at the reveal. */
export const BOARD = { y: 18, h: 32, to: 86 } as const

/** What the blind runs through before it stops on the real title. Neutral in gender, like every built-in line. */
const DECOYS = ['TEAM DELIVERY', 'ALMA DE SÚPER', 'MODO TURISTA', 'MODO AHORRO', 'TEAM QUINCENA', 'MODO FIEL']

export function persona(data: WrappedData): Persona {
  return data.narrative?.persona ?? data.persona
}

export function caps(title: string): string {
  return title.toLocaleUpperCase('es-CR')
}

export function opener(data: WrappedData): string {
  return data.firstName ? `${data.firstName}, sos` : 'Sos'
}

export function decoys(title: string): string[] {
  const real = caps(title)
  return DECOYS.filter((decoy) => decoy !== real)
}

/** Splits `text` on spaces into at most `count` lines whose longest line is as short as possible. */
export function splitLines(text: string, count: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (count <= 1 || words.length <= 1) return [words.join(' ')]
  let best: string[] = [words.join(' ')]
  let width = Infinity
  // Try every first break; the rest is split the same way.
  for (let cut = 1; cut < words.length; cut++) {
    const lines = [words.slice(0, cut).join(' '), ...splitLines(words.slice(cut).join(' '), count - 1)]
    const longest = Math.max(...lines.map((line) => line.length))
    if (longest < width) {
      best = lines
      width = longest
    }
  }
  return best
}

/** A title as the board sets it: caps, two lines (three when long), at the size that fills the board. */
export function titleLines(title: string): { lines: string[]; size: StorySize } {
  const text = caps(title)
  const lines = splitLines(text, text.length > 22 ? 3 : 2)
  const longest = Math.max(...lines.map((line) => line.length))
  return { lines, size: longest <= 10 ? 'figure' : 'headline' }
}

export function describe(data: WrappedData, shown: Shown = ALL_SHOWN): string {
  const { title, reason } = persona(data)
  // The engine's reason may name a sum: where sums are hidden the title stands alone, as on the poster.
  return sentences(`${data.firstName ? `${data.firstName}, sos` : 'Sos'} ${title}.`, shown.prose(reason))
}
