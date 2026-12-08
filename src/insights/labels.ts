import type { CategoryId } from './types'

/** Spanish label per category, as the stories print it. */
export const CATEGORY_LABELS: Record<CategoryId, string> = {
  restaurants: 'Restaurantes',
  bars: 'Bares y fiesta',
  cafes: 'Cafés y antojos',
  delivery: 'Delivery',
  groceries: 'Súper',
  convenience: 'Minisúper',
  transport: 'Transporte',
  fuel: 'Gasolina',
  travel: 'Viajes',
  streaming: 'Streaming y apps',
  software: 'Software e IA',
  shopping: 'Compras',
  home: 'Casa',
  health: 'Salud',
  fitness: 'Deporte',
  entertainment: 'Entretenimiento',
  utilities: 'Servicios',
  education: 'Educación',
  pets: 'Mascotas',
  other: 'Otros',
}
