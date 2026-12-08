import type { StoryDefinition } from '../types'
import { describe } from './copy'
import { Deductions } from './Deductions'
import { poster } from './poster'

const deductions: StoryDefinition = {
  id: 'deductions',
  title: 'Lo que nunca viste',
  duration: 21,
  theme: 'tomato',
  available: (data) => data.deductions !== null,
  describe,
  Component: Deductions,
  poster,
  // An estimate of someone's salary: the poster shows shares unless they ask for amounts.
  privateAmounts: true,
}

export default deductions
