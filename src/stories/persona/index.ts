import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Persona } from './Persona'
import { poster } from './poster'

const persona: StoryDefinition = {
  id: 'persona',
  title: 'Quién sos',
  duration: 13,
  theme: 'tomato',
  available: () => true,
  describe,
  Component: Persona,
  poster,
}

export default persona
