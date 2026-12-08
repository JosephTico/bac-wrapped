import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { poster } from './poster'
import { Purchases } from './Purchases'

const purchases: StoryDefinition = {
  id: 'purchases',
  title: 'Compras',
  duration: 12,
  theme: 'cobalt',
  available: (data) => data.totals.purchases > 0,
  describe,
  Component: Purchases,
  poster,
}

export default purchases
