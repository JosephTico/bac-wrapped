import type { StoryDefinition } from '../types'
import { BigNight } from './BigNight'
import { describe, MIN_OUTINGS, seconds } from './copy'
import { poster } from './poster'

const story: StoryDefinition = {
  id: 'big-night',
  title: 'Tu salida más cara',
  duration: (data) => (data.bigNight ? seconds(data.bigNight) : 12),
  theme: 'night',
  available: (data) => data.bigNight !== null,
  // "The most expensive of the year" needs a few outings to mean anything.
  skip: (data) => (data.bigNight?.outings ?? 0) < MIN_OUTINGS,
  describe: (data) => (data.bigNight ? describe(data.bigNight, data.coverage.months) : ''),
  Component: BigNight,
  poster,
}

export default story
