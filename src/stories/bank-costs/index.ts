import type { StoryDefinition } from '../types'
import { BankCosts } from './BankCosts'
import { describe, seconds } from './copy'
import { poster } from './poster'

const bankCosts: StoryDefinition = {
  id: 'bank-costs',
  title: 'Lo que cobró el banco',
  // Two seconds over the storyboard: the verdict's amount counts up and lands last. A row past the third adds 0.4 s.
  duration: (data) => (data.bankCosts ? seconds(data.bankCosts) : 10),
  theme: 'night',
  available: (data) => data.bankCosts !== null,
  describe,
  Component: BankCosts,
  poster,
}

export default bankCosts
