import type { Quiz, WrappedData } from '../../insights/types'

export const TEASER = 'A ver qué tan bien te conocés.'
export const RIGHT = '¡La pegaste!'
export const WRONG = 'Casi.'

/** The player waits for an answer from here, and runs this long after it. */
export const WAIT_AT = 3.6
export const AFTER_ANSWER = 4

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

export function correction(quiz: Quiz): string {
  return `Era ${quiz.options[quiz.correctIndex].label}.`
}

/** What the answer adds to the text alternative. */
export function solution(quiz: Quiz): string {
  const { label, detail } = quiz.options[quiz.correctIndex]
  return `Respuesta: ${label}. ${detail}`
}

export function describe(data: WrappedData): string {
  const { quiz } = data
  if (!quiz) return ''
  const question = `Pregunta: ${quiz.question} Opciones: ${quiz.options.map((option) => option.label).join(', ')}.`
  return answerOf(data) === null ? question : `${question} ${solution(quiz)}`
}
