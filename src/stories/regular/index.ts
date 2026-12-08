import type { StoryDefinition } from '../types'
import { describe, regular } from './copy'
import { poster } from './poster'
import { Regular } from './Regular'

const story: StoryDefinition = {
  id: 'regular',
  title: 'Tu lugar de siempre',
  // One second over the storyboard: the punch card fills more slowly, then lands.
  duration: 10,
  theme: 'guava',
  available: (data) => regular(data) !== null,
  describe,
  Component: Regular,
  poster,
}

export default story
