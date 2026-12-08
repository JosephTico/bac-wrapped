import { formatCompactColones, formatPercent } from '../../format'
import type { WrappedData } from '../../insights/types'

export const TEASER = 'A ver qué tan bien te conocés.'
export const RIGHT = '¡La pegaste!'
export const WRONG = 'Casi.'

/** The player waits for an answer from here, and runs this long after it. */
export const WAIT_AT = 3.6
/**
 * One second over the storyboard's four: the share bar now waits for the
 * verdict, and needs time on screen after it.
 */
export const AFTER_ANSWER = 5

/**
 * The block, in cqb: the question hangs from `top`, the options share what is
 * left of `height` (between `min` and `max` each) and the verdict follows
 * them. `quiz.css` and the poster lay it out from these numbers.
 */
export const BLOCK = { top: 14, height: 70, questionGap: 3, optionGap: 2, optionMin: 12, optionMax: 13.5, verdictGap: 2.5 } as const

/**
 * The answer given to each Wrapped, kept for the session. It lives outside
 * the component because a story unmounts once it is two stories away.
 */
const answers = new WeakMap<WrappedData, number>()

export function answerOf(data: WrappedData): number | null {
  return answers.get(data) ?? null
}

export function remember(data: WrappedData, index: number): void {
  answers.set(data, index)
}

/**
 * What the answer adds to the text alternative. The options are categories,
 * so the sentence is built from the category's own figures.
 */
export function solution(data: WrappedData): string {
  const { quiz } = data
  if (!quiz) return ''
  const { label } = quiz.options[quiz.correctIndex]
  const category = data.categories?.find((entry) => entry.label === label)
  if (!category) return `La respuesta era ${label}.`
  return `La respuesta era ${label}: se te fueron ${formatCompactColones(category.total.totalCrc)}, el ${formatPercent(category.share)} de lo que gastaste.`
}

export function describe(data: WrappedData): string {
  const { quiz } = data
  if (!quiz) return ''
  const question = `Pregunta: ${quiz.question} Opciones: ${quiz.options.map((option) => option.label).join(', ')}.`
  return answerOf(data) === null ? question : `${question} ${solution(data)}`
}
