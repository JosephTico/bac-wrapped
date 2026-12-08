/** The pages that have a URL of their own. Everything else (working, the player) happens on `home`. */
export type Route = 'home' | 'privacy'

export const ROUTES: Record<Route, { path: string; title: string; description: string }> = {
  home: {
    path: '/',
    title: 'BAC Wrapped',
    // The same words as `index.html`, which is what a crawler reads.
    description: 'Tu año en plata, contado con tus estados de cuenta del BAC. No oficial.',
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

/** The tab's title and the description follow the page on screen. */
export function describePage(route: Route): void {
  document.title = ROUTES[route].title
  document.querySelector('meta[name="description"]')?.setAttribute('content', ROUTES[route].description)
}
