import type { StoryDefinition } from '../types'
import { describe, topMerchant } from './copy'
import { poster } from './poster'
import { TopMerchant } from './TopMerchant'

const story: StoryDefinition = {
  id: 'top-merchant',
  title: 'Tu comercio número uno',
  // 2 s over the storyboard: the card hangs on its back before it turns, and the figure builds up before its lines.
  duration: 11,
  theme: 'mandarin',
  available: (data) => topMerchant(data) !== null,
  describe,
  Component: TopMerchant,
  interactive: true,
  poster,
}

export default story
