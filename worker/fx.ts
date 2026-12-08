import type { ApiError } from '../src/ai/types.ts'
import { addDays, costaRicaToday, daysBetween, fillDays, FX_API_MAX_DAYS, isIsoDate, isRate } from '../src/fx/series.ts'
import { fetchVenta, FxSourceError } from '../src/fx/source.ts'
import type { DayRate } from '../src/fx/series.ts'
import { UpstreamError } from './openrouter.ts'
import { BadRequest } from './validate.ts'

/** `GET /api/fx` answer: the `venta` rate of each day in the range the source has published. */
export interface FxResponse {
  rates: Record<string, number>
}

/** Days fetched before `from`, so a range starting on a day the source skipped still gets the previous rate. */
const CARRY_DAYS = 10

/** KV holds one entry per month, `fx:YYYY-MM`, with every settled day known so far. */
type MonthRates = Record<string, number>

/**
 * `GET /api/fx?from=YYYY-MM-DD&to=YYYY-MM-DD`. Days before today never change, so they
 * are served from KV once seen; anything else asks the source. Guard failures return
 * here; bad input and upstream failures throw for the caller's error mapping.
 */
export async function handleFx(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  if (request.method !== 'GET') return reply({ error: 'bad-request' } satisfies ApiError, 405, { allow: 'GET' })
  if (!isAllowedCaller(request, url.origin, env.ALLOWED_ORIGINS)) return reply({ error: 'bad-request' } satisfies ApiError, 403)

  const today = costaRicaToday()
  const { from, to } = parseRange(url.searchParams, today)
  const months = monthsBetween(from, to)
  const cached = await Promise.all(months.map((month) => readMonth(env, month)))
  const known: MonthRates = Object.assign({}, ...cached)

  const days: string[] = []
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day)
  if (days.every((day) => day < today && known[day] !== undefined)) {
    return reply({ rates: pick(known, days) } satisfies FxResponse)
  }

  const carryFrom = addDays(from, -CARRY_DAYS)
  let points: DayRate[]
  try {
    points = await fetchVenta(carryFrom, to)
  } catch (error) {
    if (error instanceof FxSourceError) throw new UpstreamError(error.message)
    throw error
  }
  const filled = fillDays(points, carryFrom, to)

  const writes = months.flatMap((month, index) => {
    const before = cached[index]
    const next: MonthRates = { ...before }
    let added = 0
    for (const [day, rate] of Object.entries(filled)) {
      if (day.startsWith(month) && day < today && next[day] === undefined) {
        next[day] = rate
        added++
      }
    }
    return added > 0 ? [env.MERCHANTS.put(`fx:${month}`, JSON.stringify(next))] : []
  })
  if (writes.length > 0) ctx.waitUntil(Promise.all(writes))

  return reply({ rates: pick(filled, days) } satisfies FxResponse)
}

function parseRange(params: URLSearchParams, today: string): { from: string; to: string } {
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  if (!isIsoDate(from) || !isIsoDate(to)) throw new BadRequest('from and to must be YYYY-MM-DD dates')
  if (from > to) throw new BadRequest('from is after to')
  if (to > today) throw new BadRequest('to is in the future')
  if (daysBetween(from, to) + 1 > FX_API_MAX_DAYS) throw new BadRequest(`at most ${FX_API_MAX_DAYS} days`)
  return { from, to }
}

/** `YYYY-MM` of every month the range touches. */
function monthsBetween(from: string, to: string): string[] {
  const months: string[] = []
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = addDays(`${month}-28`, 7).slice(0, 7)) months.push(month)
  return months
}

async function readMonth(env: Env, month: string): Promise<MonthRates> {
  const value: unknown = await env.MERCHANTS.get(`fx:${month}`, 'json')
  if (typeof value !== 'object' || value === null) return {}
  const result: MonthRates = {}
  for (const [day, rate] of Object.entries(value)) {
    if (day.startsWith(month) && isRate(rate)) result[day] = rate
  }
  return result
}

function pick(rates: Record<string, number>, days: readonly string[]): Record<string, number> {
  const result: Record<string, number> = {}
  for (const day of days) {
    const rate = rates[day]
    if (rate !== undefined) result[day] = rate
  }
  return result
}

/**
 * Same rule as the POST routes, except that browsers leave `Origin` off a same-origin
 * GET; `Sec-Fetch-Site` vouches for those.
 */
function isAllowedCaller(request: Request, self: string, extra: string): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return request.headers.get('sec-fetch-site') === 'same-origin'
  if (origin === self) return true
  return extra.split(',').some((allowed) => allowed.trim() === origin)
}

function reply(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  })
}
