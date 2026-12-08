import type { StoryDefinition } from '../types'
import { available, describe, seconds } from './copy'
import { poster } from './poster'
import { Rewards } from './Rewards'

const rewards: StoryDefinition = {
  id: 'rewards',
  title: 'Lo que te devolvieron las tarjetas',
  duration: (data) => (data.rewards ? seconds(data.rewards) : 11),
  theme: 'mandarin',
  available: (data) => data.rewards !== null && available(data.rewards),
  describe,
  Component: Rewards,
  poster,
}

export default rewards
