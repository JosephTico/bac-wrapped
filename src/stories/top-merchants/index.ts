import type { StoryDefinition } from '../types'
import { describe, rows } from './copy'
import { poster } from './poster'
import { TopMerchants } from './TopMerchants'

const story: StoryDefinition = {
  id: 'top-merchants',
  title: 'Tus comercios con más gasto',
  // Half a second over the storyboard: the wait before the first place lands.
  duration: 10.5,
  theme: 'jade',
  available: (data) => rows(data).length > 0,
  // The storyboard shows the ranking only with at least three merchants.
  skip: (data) => rows(data).length < 3,
  describe,
  Component: TopMerchants,
  interactive: true,
  poster,
}

export default story
