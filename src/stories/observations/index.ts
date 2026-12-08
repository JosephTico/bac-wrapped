import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Observations } from './Observations'
import { poster } from './poster'

const observations: StoryDefinition = {
  id: 'observations',
  title: 'Observaciones',
  // Counted only on the last board: the story holds the clock while boards remain.
  duration: 4,
  theme: 'guava',
  available: () => true,
  describe,
  Component: Observations,
  poster,
}

export default observations
