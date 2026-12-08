export const KICK_EVENT = 'livery:kick'

/** Sends the page's livery surging, the way a story kicks its own at a reveal. */
export function kickLivery(): void {
  window.dispatchEvent(new Event(KICK_EVENT))
}
