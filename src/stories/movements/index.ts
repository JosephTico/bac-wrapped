import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Movements } from './Movements'
import { poster } from './poster'

const movements: StoryDefinition = {
  id: 'movements',
  title: 'Movimientos',
  // Storyboard 8 s; the counter's build-up adds the rest.
  duration: 12,
  theme: 'cobalt',
  available: () => true,
  describe,
  Component: Movements,
  poster,
}

export default movements
