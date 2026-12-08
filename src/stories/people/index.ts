import type { StoryDefinition } from '../types'
import { describe, duration } from './copy'
import { People } from './People'
import { poster } from './poster'

const people: StoryDefinition = {
  id: 'people',
  title: 'Quién te mandó plata',
  duration,
  theme: 'cobalt',
  available: (data) => data.people !== null && (data.people.senders.length > 0 || data.people.collection !== null),
  describe,
  Component: People,
  poster,
  // Other people's names and what they typed: hidden on the poster unless the person shows them.
  hidesNames: true,
}

export default people
