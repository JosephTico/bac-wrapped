import type { StoryDefinition } from '../types'
import { Cards } from './Cards'
import { describe } from './copy'
import { poster } from './poster'

const cards: StoryDefinition = {
  id: 'cards',
  title: 'Tus tarjetas',
  duration: 9,
  theme: 'fluor',
  available: (data) => data.cards !== null && data.cards.length > 0,
  describe: (data) => (data.cards ? describe(data.cards, data.banks) : ''),
  Component: Cards,
  poster,
  // A card behind comes to the front on a tap.
  interactive: true,
}

export default cards
