import { useContext, useState } from 'react'
import { StorySlotContext } from '../types'

/**
 * State that lasts one visit to a story: it goes back to `initial` when the
 * story stops being current, so a card turned over or a board left open does
 * not hold the clock the next time the story plays.
 */
export function useVisitState<T>(initial: T): [T, (value: T) => void] {
  const active = useContext(StorySlotContext)?.active ?? false
  const [state, setState] = useState(initial)
  const [seen, setSeen] = useState(active)
  if (seen !== active) {
    setSeen(active)
    if (!active) setState(initial)
  }
  return [state, setState]
}
