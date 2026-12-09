import type { StoryDefinition } from '../types'
import { describe, observations } from './copy'
import { Observations } from './Observations'
import { poster } from './poster'

const story: StoryDefinition = {
  id: 'observations',
  title: 'Observaciones',
  // Counted only on the last board: the story holds the clock while boards remain.
  duration: 4,
  theme: 'guava',
  // Two buttons move the boards.
  interactive: true,
  // A forecast alone is not worth a story that promises observations.
  available: (data) => observations(data).length > 0,
  describe,
  Component: Observations,
  poster,
}

export default story
