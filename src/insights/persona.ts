import { formatColones, formatCompactColones, formatCount, formatPercent } from '../format'
import type { CategoryId, CategoryStat, Persona, Quiz, WrappedData } from './types'

interface Candidate {
  title: string
  /** How far past its threshold the signal is; the strongest candidate at 1 or more wins. */
  strength: number
  reason: string
}

/** Category personas: the share of spend that earns the label, and the copy. */
const CATEGORY_PERSONAS: Partial<Record<CategoryId, { threshold: number; title: string; reason: (c: CategoryStat) => string }>> = {
  delivery: {
    threshold: 0.1,
    title: 'Team delivery',
    reason: (c) => `El ${formatPercent(c.share)} de tu gasto fue delivery: ${formatCount(c.count)} pedidos.`,
  },
  bars: {
    threshold: 0.1,
    title: 'Alma de la fiesta',
    reason: (c) => `Dejaste ${formatColones(c.total.totalCrc)} en bares y fiesta, el ${formatPercent(c.share)} de tu gasto.`,
  },
  restaurants: {
    threshold: 0.2,
    title: 'Foodie de corazón',
    reason: (c) => `Comiste afuera ${formatCount(c.count)} veces y eso fue el ${formatPercent(c.share)} de tu gasto.`,
  },
  cafes: {
    threshold: 0.08,
    title: 'Funcionás con café',
    reason: (c) => `Pasaste ${formatCount(c.count)} veces por cafés y antojos, el ${formatPercent(c.share)} de tu gasto.`,
  },
  groceries: {
    threshold: 0.25,
    title: 'Estrategia de súper',
    reason: (c) => `El ${formatPercent(c.share)} de tu plata se fue en el súper, en ${formatCount(c.count)} compras.`,
  },
  transport: {
    threshold: 0.12,
    title: 'Siempre en ruta',
    reason: (c) => `Pagaste ${formatCount(c.count)} viajes y traslados, el ${formatPercent(c.share)} de tu gasto.`,
  },
  travel: {
    threshold: 0.12,
    title: 'Trotamundos',
    reason: (c) => `El ${formatPercent(c.share)} de tu gasto fue en vuelos, hoteles y viajes.`,
  },
  streaming: {
    threshold: 0.1,
    title: 'Modo suscripción',
    reason: (c) => `${formatCount(c.count)} cobros de apps y streaming: el ${formatPercent(c.share)} de tu gasto.`,
  },
  software: {
    threshold: 0.1,
    title: 'Modo developer',
    reason: (c) => `Le metiste ${formatColones(c.total.totalCrc)} a software e IA, el ${formatPercent(c.share)} de tu gasto.`,
  },
  shopping: {
    threshold: 0.25,
    title: 'Shopping sin culpa',
    reason: (c) => `El ${formatPercent(c.share)} de tu gasto fue en compras: ${formatCount(c.count)} en total.`,
  },
  fitness: {
    threshold: 0.06,
    title: 'Modo atleta',
    reason: (c) => `Le invertiste ${formatColones(c.total.totalCrc)} al deporte, el ${formatPercent(c.share)} de tu gasto.`,
  },
  entertainment: {
    threshold: 0.1,
    title: 'Plan para todo',
    reason: (c) => `${formatCount(c.count)} entradas a conciertos, cine y eventos: el ${formatPercent(c.share)} de tu gasto.`,
  },
}

/** SINPE Móvil sends in the period that make SINPE the persona on its own. */
const SINPE_PERSONA_SENDS = 60
/** Foreign countries with in-person purchases that make the user a traveller. */
const TRAVEL_PERSONA_COUNTRIES = 2
/** Card spend on paydays, as a multiple of other days, that makes the payday persona. */
const PAYDAY_PERSONA_MULTIPLIER = 2

/** The local persona, from category shares, travel, payday spend and SINPE volume, quoting only the user's own numbers. */
export function buildPersona(data: WrappedData): Persona {
  const candidates: Candidate[] = []
  for (const category of data.categories ?? []) {
    const persona = CATEGORY_PERSONAS[category.id]
    if (!persona) continue
    candidates.push({ title: persona.title, strength: category.share / persona.threshold, reason: persona.reason(category) })
  }
  if (data.travel) {
    candidates.push({
      title: 'Trotamundos',
      strength: data.travel.countries / TRAVEL_PERSONA_COUNTRIES,
      reason: `Usaste tu tarjeta en ${formatCount(data.travel.countries)} ${data.travel.countries === 1 ? 'país' : 'países'} fuera de Costa Rica.`,
    })
  }
  const multiplier = data.salary?.paydayMultiplier
  if (multiplier) {
    candidates.push({
      title: 'Quincena en llamas',
      strength: multiplier / PAYDAY_PERSONA_MULTIPLIER,
      reason: `El día de pago y los dos siguientes gastás ${new Intl.NumberFormat('es-CR', { maximumFractionDigits: 1 }).format(multiplier)} veces lo de un día normal.`,
    })
  }
  if (data.sinpe && data.sinpe.sent.count > 0) {
    const sinpeReason = `Mandaste ${formatCount(data.sinpe.sent.count)} SINPE Móvil por ${formatColones(data.sinpe.sent.totalCrc)}.`
    const byVolume = data.totals.spent.totalCrc > 0 ? data.sinpe.sent.totalCrc / data.totals.spent.totalCrc : Infinity
    candidates.push({
      title: 'SINPE en las venas',
      strength: Math.max(data.sinpe.sent.count / SINPE_PERSONA_SENDS, byVolume),
      reason: sinpeReason,
    })
  }

  const strongest = candidates.reduce<Candidate | null>((best, c) => (!best || c.strength > best.strength ? c : best), null)
  if (strongest && strongest.strength >= 1) return { title: strongest.title, reason: strongest.reason }

  const top = data.categories?.find((c) => c.id !== 'other')
  if (top) {
    return {
      title: 'Equilibrio total',
      reason: `Lo que más pesó fue ${top.label.toLowerCase()} y apenas llegó al ${formatPercent(top.share)} de tu gasto.`,
    }
  }
  if (data.totals.purchases > 0) {
    return {
      title: 'Espíritu curioso',
      reason: `Hiciste ${formatCount(data.totals.purchases)} compras en ${formatCount(data.totals.merchants)} comercios distintos.`,
    }
  }
  if (strongest) return { title: strongest.title, reason: strongest.reason }
  const statements = data.coverage.statements
  return {
    title: 'Cuentas claras',
    reason: `Revisamos ${formatCount(statements)} ${statements === 1 ? 'estado de cuenta' : 'estados de cuenta'} de tu año.`,
  }
}

/** FNV-1a over a string: a stable 32-bit seed. */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** mulberry32: a small deterministic PRNG in [0, 1). */
function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(items: T[], next: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Guess the top category. The answer is the category with the most spend;
 * two distractors come from ranks 2 to 5. `other` is left out: it is not an
 * answer anyone can guess. The order depends only on the statements.
 */
export function buildQuiz(data: WrappedData): Quiz | null {
  const ranked = (data.categories ?? []).filter((c) => c.id !== 'other')
  if (ranked.length < 3) return null
  const next = random(
    hash(`${data.coverage.from}|${data.coverage.to}|${data.totals.purchases}|${Math.round(data.totals.spent.totalCrc)}`),
  )
  const [answer, ...rest] = ranked
  const distractors = shuffle(rest.slice(0, 4), next).slice(0, 2)
  const options = shuffle([answer, ...distractors], next)
  return {
    question: '¿En qué se te fue más plata?',
    options: options.map((c) => ({
      label: c.label,
      detail: `${formatCompactColones(c.total.totalCrc)} · ${formatPercent(c.share)}`,
    })),
    correctIndex: options.indexOf(answer) as Quiz['correctIndex'],
  }
}
