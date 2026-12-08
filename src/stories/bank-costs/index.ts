import type { StoryDefinition } from '../types'
import { BankCosts } from './BankCosts'
import { describe } from './copy'
import { poster } from './poster'

const bankCosts: StoryDefinition = {
  id: 'bank-costs',
  title: 'Lo que cobró el banco',
  // Two seconds over the storyboard: the verdict's amount counts up and lands last.
  duration: 10,
  theme: 'night',
  available: (data) => data.bankCosts !== null,
  describe,
  Component: BankCosts,
  poster,
}

export default bankCosts
