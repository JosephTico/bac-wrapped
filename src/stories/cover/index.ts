import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Cover } from './Cover'
import { poster } from './poster'

const cover: StoryDefinition = {
  id: 'cover',
  title: 'Portada',
  // It waits for the person's first move, which is how they learn the way; its label asks again if they stay.
  duration: Infinity,
  theme: 'fluor',
  available: () => true,
  describe,
  Component: Cover,
  poster,
  // The storyboard gives the cover no share bar; `S` still opens the sheet.
  shareBar: false,
}

export default cover
