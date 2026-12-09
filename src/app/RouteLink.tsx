import type { ReactNode } from 'react'
import { sound } from '../sound'
import { navigate, ROUTES, type Route } from './route'

interface RouteLinkProps {
  to: Route
  className?: string
  'aria-label'?: string
  children: ReactNode
}

/** A real link to one of the app's pages. A plain press changes page in place; any other opens it as the browser would. */
export function RouteLink({ to, children, ...rest }: RouteLinkProps) {
  return (
    <a
      {...rest}
      href={ROUTES[to].path}
      {...sound(to === 'home' ? 'page-back' : 'page')}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        navigate(to)
      }}
    >
      {children}
    </a>
  )
}
