import type { StoryDefinition } from '../types'
import { describe, topMerchant } from './copy'
import { poster } from './poster'
import { TopMerchant } from './TopMerchant'

const story: StoryDefinition = {
  id: 'top-merchant',
  title: 'Tu comercio número uno',
  duration: 14,
  theme: 'mandarin',
  available: (data) => topMerchant(data) !== null,
  describe,
  Component: TopMerchant,
  interactive: true,
  poster,
}

export default story
