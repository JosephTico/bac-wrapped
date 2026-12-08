import { flushSync } from 'react-dom'

/** Resolves when the last screen change has finished showing; the next one waits for it. */
let showing: Promise<void> = Promise.resolve()

/**
 * Changes screen inside a view transition. `start` turns the upload page into
 * the working screen, `board` rolls a screen up into the player, `back`
 * drops back to the upload page. Choreographed in `app.css`.
 *
 * Changes never cut one another short: each waits for the one before it to
 * finish, then runs. The returned promise resolves when this one has been
 * shown in full, and never rejects.
 */
export function changeScreen(type: 'start' | 'board' | 'back', update: () => void): Promise<void> {
  showing = showing.then(() => {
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
    // Skipped by something outside this module: the screen has changed all the same, so that is no error to report.
    transition.ready.catch(() => {})
    return transition.finished.catch(() => {})
  })
  return showing
}
