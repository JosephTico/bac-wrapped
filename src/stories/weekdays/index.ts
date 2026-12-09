import type { StoryDefinition } from '../types'
import { describe, MIN_PURCHASES } from './copy'
import { poster } from './poster'
import { Weekdays } from './Weekdays'

const weekdays: StoryDefinition = {
  id: 'weekdays',
  title: 'Tu semana',
  duration: 9,
  theme: 'jade',
  available: (data) => data.weekdays !== null,
  // A favourite day needs purchases to choose from.
  skip: (data) => data.totals.purchases < MIN_PURCHASES,
  describe: (data) => (data.weekdays ? describe(data.weekdays) : ''),
  Component: Weekdays,
  poster,
}

export default weekdays
