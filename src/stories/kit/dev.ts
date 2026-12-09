/**
 * Development-only switches read from the address, for looking at the edges
 * of a layout without changing the sample year. A build has none of them:
 * `devQuery` is always null there.
 *
 *   &floor=50      names are fitted as they were before they had a floor
 *   &longnames=1   every merchant, place and plan name is one of `LONG_NAMES`
 *   &labels=1      `categories`: the app's longest labels in its smallest rows (2 and 3: the next pages)
 */
export function devQuery(name: 'floor' | 'longnames' | 'labels'): number | null {
  if (!import.meta.env.DEV || typeof location === 'undefined') return null
  const value = Number(new URLSearchParams(location.search).get(name))
  return Number.isFinite(value) && value > 0 ? value : null
}

/** Invented names as long as the longest a statement holds: several words, an unbroken one, accents. */
const LONG_NAMES = {
  merchant: [
    'Distribuidora Centroamericana de Repuestos',
    'Supermercado y Licorera La Esquina del Sabor',
    'Electrodomesticosyferreteria.com',
    'Corporación Gastronómica Internacional',
    'Panadería y Repostería Doña Hortensia',
  ],
  place: ['Santiago de los Caballeros', 'República Dominicana', 'Ciudad de Guatemala', 'Tegucigalpa', 'San Pedro Sula'],
  person: ['María de los Ángeles Villalobos Montenegro', 'Juan Francisco Echeverría Bustamante', 'Maximiliano Wolfeschlegelstein'],
} as const

/** `name`, or under `&longnames=1` a long invented one of its kind and in its case: the same one for the same `index`. */
export function devLongName(name: string, index = 0, kind: keyof typeof LONG_NAMES = 'merchant'): string {
  if (devQuery('longnames') === null) return name
  const names = LONG_NAMES[kind]
  const long = names[Math.abs(index) % names.length]
  return name === name.toLocaleUpperCase('es') ? long.toLocaleUpperCase('es') : long
}
