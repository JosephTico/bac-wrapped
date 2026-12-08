import type { StoryDefinition } from '../types'
import { describe, duration } from './copy'
import { poster } from './poster'
import { Salary } from './Salary'

const salary: StoryDefinition = {
  id: 'salary',
  title: 'Días de pago',
  duration,
  theme: 'mandarin',
  available: (data) => data.salary !== null,
  describe,
  Component: Salary,
  poster,
  // What someone earns is theirs to show: amounts stay off the poster unless they ask for them.
  privateAmounts: true,
}

export default salary
