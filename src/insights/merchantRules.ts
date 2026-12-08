/**
 * Curated merchants the app classifies without asking the AI. One entry per
 * key exactly as `normalizeMerchant` produces it, sorted by key.
 *
 * `country` is set only for chains that exist in one country; for
 * multinational brands it stays null and the `Lugar` of the purchase decides.
 * `online` is true for anything bought on the internet or billed remotely.
 */

import type { CategoryId } from './types'

export interface MerchantRule {
  key: string
  name: string
  category: CategoryId
  online: boolean
  country: string | null
  city: string | null
}

export const MERCHANT_RULES: MerchantRule[] = [
  { key: '1PASSWORD', name: '1Password', category: 'software', online: true, country: null, city: null },
  { key: '7-ELEVEN', name: '7-Eleven', category: 'convenience', online: false, country: null, city: null },
  { key: 'ADIDAS', name: 'Adidas', category: 'shopping', online: false, country: null, city: null },
  { key: 'AEROMEXICO', name: 'Aeroméxico', category: 'travel', online: true, country: null, city: null },
  { key: 'AIRBNB', name: 'Airbnb', category: 'travel', online: true, country: null, city: null },
  { key: 'ALIEXPRESS', name: 'AliExpress', category: 'shopping', online: true, country: null, city: null },
  { key: 'AMAZON', name: 'Amazon', category: 'shopping', online: true, country: null, city: null },
  { key: 'AMAZON DIGITAL', name: 'Amazon Digital', category: 'streaming', online: true, country: null, city: null },
  { key: 'AMAZON PRIME', name: 'Amazon Prime', category: 'streaming', online: true, country: null, city: null },
  { key: 'AMPM', name: 'AMPM', category: 'convenience', online: false, country: 'CR', city: null },
  { key: 'ANTHROPIC', name: 'Claude', category: 'software', online: true, country: null, city: null },
  { key: 'APPLE', name: 'Apple', category: 'streaming', online: true, country: null, city: null },
  { key: 'AUTO MERCADO', name: 'Auto Mercado', category: 'groceries', online: false, country: 'CR', city: null },
  { key: 'AVIANCA', name: 'Avianca', category: 'travel', online: true, country: null, city: null },
  { key: 'BERSHKA', name: 'Bershka', category: 'shopping', online: false, country: null, city: null },
  { key: 'BOOKING.COM', name: 'Booking.com', category: 'travel', online: true, country: null, city: null },
  { key: 'BURGER KING', name: 'Burger King', category: 'restaurants', online: false, country: null, city: null },
  { key: 'CINEMARK', name: 'Cinemark', category: 'entertainment', online: false, country: null, city: null },
  { key: 'CLARO', name: 'Claro', category: 'utilities', online: true, country: null, city: null },
  { key: 'CLOUDFLARE', name: 'Cloudflare', category: 'software', online: true, country: null, city: null },
  { key: 'CNFL', name: 'CNFL', category: 'utilities', online: true, country: null, city: null },
  { key: 'COPA AIRLINES', name: 'Copa Airlines', category: 'travel', online: true, country: null, city: null },
  { key: 'DIDI', name: 'DiDi', category: 'transport', online: false, country: null, city: null },
  { key: 'DIDI FOOD', name: 'DiDi Food', category: 'delivery', online: true, country: null, city: null },
  { key: 'DISNEY+', name: 'Disney+', category: 'streaming', online: true, country: null, city: null },
  { key: 'EBAY', name: 'eBay', category: 'shopping', online: true, country: null, city: null },
  { key: 'EPA', name: 'EPA', category: 'home', online: false, country: null, city: null },
  { key: 'EVENTCR', name: 'EventCR', category: 'entertainment', online: true, country: null, city: null },
  { key: 'FRESH MARKET', name: 'Fresh Market', category: 'convenience', online: false, country: 'CR', city: null },
  { key: 'GITHUB', name: 'GitHub', category: 'software', online: true, country: null, city: null },
  { key: 'GNC', name: 'GNC', category: 'health', online: false, country: null, city: null },
  { key: 'GOLLO', name: 'Gollo', category: 'shopping', online: false, country: null, city: null },
  { key: 'GOOGLE', name: 'Google', category: 'software', online: true, country: null, city: null },
  { key: 'GOOGLE FI', name: 'Google Fi', category: 'utilities', online: true, country: null, city: null },
  { key: 'GOOGLE ONE', name: 'Google One', category: 'streaming', online: true, country: null, city: null },
  { key: 'H&M', name: 'H&M', category: 'shopping', online: false, country: null, city: null },
  { key: 'HETZNER', name: 'Hetzner', category: 'software', online: true, country: null, city: null },
  { key: 'HOLAFLY', name: 'Holafly', category: 'utilities', online: true, country: null, city: null },
  { key: 'JETBLUE', name: 'JetBlue', category: 'travel', online: true, country: null, city: null },
  { key: 'KFC', name: 'KFC', category: 'restaurants', online: false, country: null, city: null },
  { key: 'KOLBI', name: 'kölbi', category: 'utilities', online: true, country: null, city: null },
  { key: 'LYFT', name: 'Lyft', category: 'transport', online: false, country: null, city: null },
  { key: 'MAS X MENOS', name: 'Más x Menos', category: 'groceries', online: false, country: 'CR', city: null },
  { key: 'MAX', name: 'Max', category: 'streaming', online: true, country: null, city: null },
  { key: 'MCDONALDS', name: "McDonald's", category: 'restaurants', online: false, country: null, city: null },
  { key: 'MEGA SUPER', name: 'Megasuper', category: 'groceries', online: false, country: 'CR', city: null },
  { key: 'MERCADO LIBRE', name: 'Mercado Libre', category: 'shopping', online: true, country: null, city: null },
  { key: 'META', name: 'Meta', category: 'software', online: true, country: null, city: null },
  { key: 'MICROSOFT', name: 'Microsoft', category: 'software', online: true, country: null, city: null },
  { key: 'NETFLIX', name: 'Netflix', category: 'streaming', online: true, country: null, city: null },
  { key: 'NIKE', name: 'Nike', category: 'shopping', online: false, country: null, city: null },
  { key: 'NINTENDO', name: 'Nintendo', category: 'entertainment', online: true, country: null, city: null },
  { key: 'NOVA CINEMAS', name: 'Nova Cinemas', category: 'entertainment', online: false, country: 'CR', city: null },
  { key: 'NOVEX', name: 'Novex', category: 'home', online: false, country: 'CR', city: null },
  { key: 'OFFICE DEPOT', name: 'Office Depot', category: 'shopping', online: false, country: null, city: null },
  { key: 'OPENAI', name: 'ChatGPT', category: 'software', online: true, country: null, city: null },
  { key: 'OXXO', name: 'OXXO', category: 'convenience', online: false, country: null, city: null },
  { key: 'PALI', name: 'Palí', category: 'groceries', online: false, country: 'CR', city: null },
  { key: 'PATREON', name: 'Patreon', category: 'streaming', online: true, country: null, city: null },
  { key: 'PEQUENO MUNDO', name: 'Pequeño Mundo', category: 'shopping', online: false, country: 'CR', city: null },
  { key: 'PLAYSTATION', name: 'PlayStation', category: 'entertainment', online: true, country: null, city: null },
  { key: 'PRICESMART', name: 'PriceSmart', category: 'groceries', online: false, country: null, city: null },
  { key: 'PULL&BEAR', name: 'Pull&Bear', category: 'shopping', online: false, country: null, city: null },
  { key: 'RAPPI', name: 'Rappi', category: 'delivery', online: true, country: null, city: null },
  { key: 'SEPHORA', name: 'Sephora', category: 'shopping', online: false, country: null, city: null },
  { key: 'SHEIN', name: 'Shein', category: 'shopping', online: true, country: null, city: null },
  { key: 'SIMAN', name: 'Siman', category: 'shopping', online: false, country: null, city: null },
  { key: 'SPOTIFY', name: 'Spotify', category: 'streaming', online: true, country: null, city: null },
  { key: 'STARBUCKS', name: 'Starbucks', category: 'cafes', online: false, country: null, city: null },
  { key: 'STEAM', name: 'Steam', category: 'entertainment', online: true, country: null, city: null },
  { key: 'STRADIVARIUS', name: 'Stradivarius', category: 'shopping', online: false, country: null, city: null },
  { key: 'TELECABLE', name: 'Telecable', category: 'utilities', online: true, country: null, city: null },
  { key: 'TEMU', name: 'Temu', category: 'shopping', online: true, country: null, city: null },
  { key: 'UBER', name: 'Uber', category: 'transport', online: false, country: null, city: null },
  { key: 'UBER EATS', name: 'Uber Eats', category: 'delivery', online: true, country: null, city: null },
  { key: 'UNIMART', name: 'Unimart', category: 'shopping', online: true, country: null, city: null },
  { key: 'VINDI', name: 'Vindi', category: 'convenience', online: false, country: 'CR', city: null },
  { key: 'WALMART', name: 'Walmart', category: 'groceries', online: false, country: null, city: null },
  { key: 'X', name: 'X', category: 'streaming', online: true, country: null, city: null },
  { key: 'YOUTUBE PREMIUM', name: 'YouTube Premium', category: 'streaming', online: true, country: null, city: null },
  { key: 'ZARA', name: 'Zara', category: 'shopping', online: false, country: null, city: null },
]
