export const KICK_EVENT = 'livery:kick'

/** Where a kick comes from: a horizontal position in the viewport, or null for the forward surge that leads into the working screen. */
export interface KickDetail {
  x: number | null
}

/**
 * Shoves the page's livery toward what caused it: the centre of `source`
 * (the control pressed, or where files landed), or a pointer's `clientX`.
 * Without a source it is the forward surge.
 */
export function kickLivery(source?: Element | number | null): void {
  let x: number | null = null
  if (typeof source === 'number') x = source
  else if (source) {
    const box = source.getBoundingClientRect()
    x = box.left + box.width / 2
  }
  window.dispatchEvent(new CustomEvent<KickDetail>(KICK_EVENT, { detail: { x } }))
}
