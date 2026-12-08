import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { poster } from './poster'
import { Subscriptions } from './Subscriptions'

const subscriptions: StoryDefinition = {
  id: 'subscriptions',
  title: 'Suscripciones',
  duration: 10,
  theme: 'guava',
  available: (data) => data.subscriptions !== null,
  describe: (data) => (data.subscriptions ? describe(data.subscriptions) : ''),
  Component: Subscriptions,
  poster,
}

export default subscriptions
