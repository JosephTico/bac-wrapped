import type { StoryDefinition } from '../types'
import { BiggestPurchase } from './BiggestPurchase'
import { describe } from './copy'
import { poster } from './poster'

const biggestPurchase: StoryDefinition = {
  id: 'biggest-purchase',
  title: 'La compra más grande',
  duration: 12,
  theme: 'tomato',
  available: (data) => data.extremes !== null,
  describe: (data, shown) => (data.extremes ? describe(data.extremes, shown) : ''),
  Component: BiggestPurchase,
  poster,
}

export default biggestPurchase
