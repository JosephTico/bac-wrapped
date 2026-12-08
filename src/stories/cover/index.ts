import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Cover } from './Cover'
import { poster } from './poster'

const cover: StoryDefinition = {
  id: 'cover',
  title: 'Portada',
  duration: 6,
  theme: 'fluor',
  available: () => true,
  describe,
  Component: Cover,
  poster,
  // The storyboard gives the cover no share bar; `S` still opens the sheet.
  shareBar: false,
}

export default cover
