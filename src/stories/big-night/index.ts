import type { StoryDefinition } from '../types'
import { BigNight } from './BigNight'
import { describe } from './copy'
import { poster } from './poster'

const story: StoryDefinition = {
  id: 'big-night',
  title: 'Tu noche más grande',
  // One second over the storyboard: a held beat before the bill, which builds up before it lands.
  duration: 11,
  theme: 'night',
  available: (data) => data.bigNight !== null,
  describe: (data) => (data.bigNight ? describe(data.bigNight) : ''),
  Component: BigNight,
  poster,
}

export default story
