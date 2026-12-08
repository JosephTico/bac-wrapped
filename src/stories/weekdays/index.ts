import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { poster } from './poster'
import { Weekdays } from './Weekdays'

const weekdays: StoryDefinition = {
  id: 'weekdays',
  title: 'Tu semana',
  duration: 9,
  theme: 'jade',
  available: (data) => data.weekdays !== null,
  describe: (data) => (data.weekdays ? describe(data.weekdays) : ''),
  Component: Weekdays,
  poster,
}

export default weekdays
