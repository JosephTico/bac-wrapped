import type { StoryDefinition } from '../types'
import { BigNight } from './BigNight'
import { describe, MIN_OUTINGS } from './copy'
import { poster } from './poster'

const story: StoryDefinition = {
  id: 'big-night',
  title: 'Tu salida más cara',
  // The storyboard adds 0.7 s per stop past the third; `duration` cannot read the data, and five stops still settle by 10 s.
  duration: 12,
  theme: 'night',
  available: (data) => data.bigNight !== null,
  // "The most expensive of the year" needs a few outings to mean anything.
  skip: (data) => (data.bigNight?.outings ?? 0) < MIN_OUTINGS,
  describe: (data) => (data.bigNight ? describe(data.bigNight) : ''),
  Component: BigNight,
  poster,
}

export default story
