import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { poster } from './poster'
import { Travel } from './Travel'

const travel: StoryDefinition = {
  id: 'travel',
  title: 'Viajes',
  duration: 11,
  theme: 'cobalt',
  available: (data) => data.travel !== null && data.travel.places.length > 0,
  describe: (data) => (data.travel ? describe(data.travel) : ''),
  Component: Travel,
  poster,
}

export default travel
