import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Months } from './Months'
import { poster } from './poster'

const months: StoryDefinition = {
  id: 'months',
  title: 'Mes a mes',
  duration: 12,
  theme: 'mandarin',
  available: (data) => data.months !== null,
  describe,
  Component: Months,
  poster,
  // Rows with purchases open on a tap.
  interactive: true,
}

export default months
