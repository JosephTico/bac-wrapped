import { useContext, useEffect, useRef, type RefObject } from 'react'
import { StorySlotContext } from '../types'
import { useVisitState } from './visit'

/** One story's open node, for `ExpandNode` and for the story's own buttons. */
export interface ExpandNodeState<T> {
  /** The node that is open, or null. Keep the story `waiting` and its other nodes `inert` while it is not null. */
  open: T | null
  /** The node whose panel is drawn: the open one, and the one folding until it has folded. */
  shown: T | null
  /** A tap on a node: opens it from that element, or folds it when it is the open one. */
  toggle(id: T, node: HTMLElement): void
  close(): void
  /** For `ExpandNode`: the element the open node grows from and gives focus back to. */
  origin: RefObject<HTMLElement | null>
  /** For `ExpandNode`: the fold has ended. */
  settle(): void
}

/**
 * The open node of a story whose nodes expand (see `Expand.tsx`). It folds on
 * `Escape`, before the key reaches the player, and on a new visit; opening
 * one holds the story.
 */
export function useExpandNode<T>(): ExpandNodeState<T> {
  const slot = useContext(StorySlotContext)
  const active = slot?.active === true
  const hold = slot?.hold
  const [open, setOpen] = useVisitState<T | null>(null)
  const [shown, setShown] = useVisitState<T | null>(null)
  const origin = useRef<HTMLElement | null>(null)

  const toggle = (id: T, node: HTMLElement) => {
    hold?.()
    if (Object.is(open, id)) return setOpen(null)
    origin.current = node
    setOpen(id)
    setShown(id)
  }
  const close = () => setOpen(null)
  const settle = () => setShown(null)

  const isOpen = open !== null
  useEffect(() => {
    if (!active || !isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // A dialog over the story (the share sheet) closes on this key: the node behind it stays open.
      if (event.target instanceof Element && event.target.closest('dialog')) return
      event.preventDefault()
      setOpen(null)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [active, isOpen, setOpen])

  return { open, shown, toggle, close, origin, settle }
}
