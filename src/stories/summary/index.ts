import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { poster } from './poster'
import { Summary } from './Summary'

const summary: StoryDefinition = {
  id: 'summary',
  title: 'Resumen',
  // The last stop: it stays until the person shares, replays or starts over.
  duration: Infinity,
  theme: 'fluor',
  available: () => true,
  describe,
  Component: Summary,
  poster,
  // Its own buttons replace the share bar.
  interactive: true,
  shareBar: false,
}

export default summary
