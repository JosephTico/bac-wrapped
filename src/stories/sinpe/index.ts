import type { StoryDefinition } from '../types'
import { describe, duration } from './copy'
import { poster } from './poster'
import { Sinpe } from './Sinpe'

const sinpe: StoryDefinition = {
  id: 'sinpe',
  title: 'SINPE Móvil',
  duration,
  theme: 'jade',
  available: (data) => data.sinpe !== null,
  describe,
  Component: Sinpe,
  poster,
  // The memos are text people typed: the share sheet offers to leave them out.
  hidesDescriptions: true,
}

export default sinpe
