import type { StoryDefinition } from '../types'
import { AFTER_ANSWER, describe, WAIT_AT } from './copy'
import { poster } from './poster'
import { Quiz } from './Quiz'

const story: StoryDefinition = {
  id: 'quiz',
  title: 'Adivinanza',
  // The clock stops at `WAIT_AT` until there is an answer, then runs out.
  duration: WAIT_AT + AFTER_ANSWER,
  theme: 'cobalt',
  available: (data) => data.quiz !== null,
  describe,
  Component: Quiz,
  interactive: true,
  poster,
}

export default story
