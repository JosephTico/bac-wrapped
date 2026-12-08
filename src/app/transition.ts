import { flushSync } from 'react-dom'

/**
 * Changes screen inside a view transition. `fade` is the cross-fade between
 * the upload page and the working route; `roll` sends the screen upward with
 * the next one attached below, the way stories change. Styled in `app.css`.
 */
export function changeScreen(type: 'fade' | 'roll', update: () => void): void {
  if (!document.startViewTransition) {
    update()
    return
  }
  const commit = () => flushSync(update)
  let transition: ViewTransition
  try {
    transition = document.startViewTransition({ update: commit, types: [type] })
  } catch {
    // Browsers with view transitions but without typed ones take only the callback, and cross-fade.
    transition = document.startViewTransition(commit)
  }
  // A second change before the first one ends skips the first: that is the intent, not an error to report.
  transition.finished.catch(() => {})
  transition.ready.catch(() => {})
}
