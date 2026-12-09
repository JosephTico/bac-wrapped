import { useContext, useState } from 'react'
import { StorySlotContext } from '../types'

/**
 * State that lasts one visit to a story: it goes back to `initial` when the
 * story stops being current or plays again from the start, so a card turned
 * over or a board left open does not hold the clock the next time the story
 * plays.
 */
export function useVisitState<T>(initial: T): [T, (value: T) => void] {
  const slot = useContext(StorySlotContext)
  // A replay starts a new visit with a new epoch.
  const visit = slot?.active ? slot.epoch : -1
  const [state, setState] = useState(initial)
  const [seen, setSeen] = useState(visit)
  if (seen !== visit) {
    setSeen(visit)
    setState(initial)
  }
  return [state, setState]
}
