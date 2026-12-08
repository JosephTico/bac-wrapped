import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Movements } from './Movements'
import { poster } from './poster'

const movements: StoryDefinition = {
  id: 'movements',
  title: 'Movimientos',
  duration: 8,
  theme: 'cobalt',
  available: () => true,
  describe,
  Component: Movements,
  poster,
}

export default movements
