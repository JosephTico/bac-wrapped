import { TAGLINE } from '../site'

/** The pages that have a URL of their own. Everything else (working, the player) happens on `home`. */
export type Route = 'home' | 'privacy'

export const ROUTES: Record<Route, { path: string; title: string; description: string }> = {
  home: {
    path: '/',
    title: 'BAC Wrapped',
    description: TAGLINE,
  },
  privacy: {
    path: '/privacidad',
    title: 'Política de privacidad | BAC Wrapped',
    description: 'Qué datos trata BAC Wrapped, cuáles salen de tu dispositivo y qué se guarda.',
  },
}

/** The page a path names. Unknown paths are the home page, as the server answers them with it. */
export function readRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '').toLowerCase()
  return path === ROUTES.privacy.path ? 'privacy' : 'home'
}

/** Fired after `navigate` changes the URL; the browser's own back and forward fire `popstate`. */
export const ROUTE_EVENT = 'app:route'

/** Goes to a page: a new history entry, then the app shows what the URL says. */
export function navigate(route: Route): void {
  if (readRoute(location.pathname) !== route) history.pushState(null, '', ROUTES[route].path)
  window.dispatchEvent(new Event(ROUTE_EVENT))
}

/** The tab's title and the descriptions (the page's own and the one a shared link shows) follow the page on screen. */
export function describePage(route: Route): void {
  const { title, description } = ROUTES[route]
  document.title = title
  document.querySelector('meta[name="description"]')?.setAttribute('content', description)
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', description)
}

/**
 * The player's history entry: the same URL, marked in `history.state`. Back,
 * the button or the edge swipe, then closes the player instead of leaving
 * the site and losing the Wrapped, which lives in memory only.
 */
export function isPlayerEntry(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'player' in state && state.player === true
}

/** Adds the player's entry, once. */
export function pushPlayerEntry(): void {
  if (!isPlayerEntry(history.state)) history.pushState({ player: true }, '')
}
