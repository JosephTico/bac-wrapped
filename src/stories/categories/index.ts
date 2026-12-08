import type { StoryDefinition } from '../types'
import { Categories } from './Categories'
import { boards, describe } from './copy'
import { poster } from './poster'

const story: StoryDefinition = {
  id: 'categories',
  title: 'En qué se te fue',
  duration: 11,
  theme: 'fluor',
  available: (data) => boards(data).length > 0,
  describe,
  Component: Categories,
  interactive: true,
  poster,
}

export default story
