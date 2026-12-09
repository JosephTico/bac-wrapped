import { useEffect, useState, type RefObject } from 'react'
import { usePageHidden } from '../../player/usePageHidden'

/**
 * Somebody can see the element: part of it is on screen and the tab is the
 * one shown. The preview plays only then, so nothing runs behind a hidden
 * tab or far up a scrolled page.
 */
export function useLooking(element: RefObject<Element | null>): boolean {
  const hidden = usePageHidden()
  const [onScreen, setOnScreen] = useState(false)
  useEffect(() => {
    const target = element.current
    if (!target) return
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.25 })
    observer.observe(target)
    return () => observer.disconnect()
  }, [element])
  return onScreen && !hidden
}

/** Runs `task` once the page is up and the browser has nothing better to do. Returns the way to call it off. */
export function whenIdle(task: () => void): () => void {
  if ('requestIdleCallback' in window) {
    const id = requestIdleCallback(task, { timeout: 2000 })
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(task, 400)
  return () => clearTimeout(id)
}
