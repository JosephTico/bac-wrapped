import { describe, expect, it } from 'vitest'
import { readRoute, ROUTES } from './route'

describe('readRoute', () => {
  it('reads the privacy page with or without a trailing slash, in any case', () => {
    expect(readRoute('/privacidad')).toBe('privacy')
    expect(readRoute('/privacidad/')).toBe('privacy')
    expect(readRoute('/Privacidad')).toBe('privacy')
  })

  it('treats every other path as the home page, as the server does', () => {
    expect(readRoute('/')).toBe('home')
    expect(readRoute('')).toBe('home')
    expect(readRoute('/privacidad/otra')).toBe('home')
    expect(readRoute('/privacidades')).toBe('home')
    expect(readRoute('/x/privacidad')).toBe('home')
  })

  it('round-trips every page through its own path', () => {
    for (const route of ['home', 'privacy'] as const) expect(readRoute(ROUTES[route].path)).toBe(route)
  })
})
