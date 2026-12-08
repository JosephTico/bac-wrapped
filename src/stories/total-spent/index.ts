import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { poster } from './poster'
import { TotalSpent } from './TotalSpent'

const totalSpent: StoryDefinition = {
  id: 'total-spent',
  title: 'Total gastado',
  // Storyboard 12 s; the last leg of the count now hangs before it lands.
  duration: 16,
  theme: 'tomato',
  available: (data) => data.totals.purchases > 0,
  describe,
  Component: TotalSpent,
  poster,
}

export default totalSpent
