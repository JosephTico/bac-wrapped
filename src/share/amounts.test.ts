import { beforeAll, describe, expect, it, vi } from 'vitest'
import { formatColones, formatCompactColones, formatMoney } from '../format'
import { buildPersona, buildQuiz } from '../insights/persona'
import type { WrappedData } from '../insights/types'
import { sampleWrapped } from '../sample/wrapped'
import { STORY_IDS } from '../stories/ids'
import { STORIES } from '../stories/registry'
import { DEFAULT_POSTER_OPTIONS, type PosterOptions } from './options'
import { Poster } from './poster'
import { shownWith } from './shown'
import { signedNames } from './sums'

type Draw = (poster: Poster, data: WrappedData, options: PosterOptions) => void | Promise<void>
const posters = import.meta.glob<{ poster: Draw }>('../stories/*/poster.ts', { eager: true })
const drawOf = (id: string): Draw | undefined => posters[`../stories/${id}/poster.ts`]?.poster

/**
 * The sample year, with the quiz and the persona as the engine writes them:
 * the sample's own are hand-written and carry no amount, the engine's do
 * (`₡2,9 M · 17%`, `Dejaste ₡… en bares y fiesta`).
 */
const year: WrappedData = { ...sampleWrapped, quiz: buildQuiz(sampleWrapped) ?? sampleWrapped.quiz, persona: buildPersona(sampleWrapped), narrative: null }
const hidden: PosterOptions = { ...DEFAULT_POSTER_OPTIONS, hideAmounts: true }

/** A canvas that draws nothing and keeps every string it is asked to draw. Letters are half their size wide. */
function canvas(): { ctx: CanvasRenderingContext2D; drawn: string[] } {
  const drawn: string[] = []
  const state: Record<string | symbol, unknown> = { font: '10px sans-serif' }
  const size = () => Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 10)
  const proxy = new Proxy(state, {
    has: () => true,
    get(target, key) {
      if (key in target) return target[key]
      if (key === 'fillText' || key === 'strokeText') return (text: unknown) => void drawn.push(String(text))
      if (key === 'measureText') return (text: unknown) => ({ width: String(text).length * size() * 0.5, actualBoundingBoxAscent: size() * 0.7, actualBoundingBoxDescent: size() * 0.2 })
      return () => undefined
    },
    set(target, key, value) {
      target[key] = value
      return true
    },
  })
  return { ctx: proxy as unknown as CanvasRenderingContext2D, drawn }
}

/**
 * Everything a story's poster writes with these options, the signature
 * included: each string the canvas draws, and each sticker's text whole (a
 * sticker draws its figures one by one).
 */
async function strings(id: string, data: WrappedData, options: PosterOptions): Promise<string[]> {
  const { ctx, drawn } = canvas()
  const poster = new Poster(ctx, { style: {} } as HTMLElement, options, data.year, signedNames(data))
  const sticker = poster.sticker.bind(poster)
  poster.sticker = (text, at) => {
    drawn.push(text)
    return sticker(text, at)
  }
  await drawOf(id)?.(poster, data, options)
  poster.signature()
  return drawn.map((text) => text.replace(/[\u00a0\u202f]/g, ' '))
}

/**
 * Every sum of money in the data, in every way the app prints one. The full
 * forms also without their sign, for sums of a thousand and up: `350` alone
 * is a count, and `40 mil` alone is the start of `40 millas`.
 */
function sums(data: unknown): string[] {
  const found = new Set<string>()
  const walk = (value: unknown, key: string) => {
    if (typeof value === 'number') {
      if (!/crc|usd|amount/i.test(key) || !Number.isFinite(value) || value === 0) return
      const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ')
      found.add(plain(formatCompactColones(value)))
      for (const text of [formatColones(value), formatMoney(value, 'USD')].map(plain)) {
        found.add(text)
        if (Math.abs(value) >= 1000) found.add(text.replace(/^-?[₡$]/, ''))
      }
    } else if (Array.isArray(value)) value.forEach((item) => walk(item, key))
    else if (value && typeof value === 'object') for (const [name, item] of Object.entries(value)) walk(item, name)
  }
  walk(data, '')
  return [...found]
}

describe('a poster drawn with amounts hidden', () => {
  const money = sums(year)

  beforeAll(() => {
    vi.stubGlobal('getComputedStyle', () => ({ color: 'rgb(0, 0, 0)', getPropertyValue: () => '' }))
    vi.stubGlobal('Path2D', class {})
    // The sticker reads the width of a tabular figure from the page.
    vi.stubGlobal('document', { body: { append: () => undefined }, createElement: () => ({ style: {}, remove: () => undefined, getBoundingClientRect: () => ({ width: 600 }) }) })
  })

  it('has every story and every sum of the year to check', () => {
    expect(STORY_IDS.filter((id) => !drawOf(id))).toEqual([])
    expect(money.length).toBeGreaterThan(40)
    expect(year.quiz?.options.every((option) => option.detail.includes('₡'))).toBe(true)
  })

  it.each(STORY_IDS)('%s shows no currency sign, no mask and no sum of money', async (id) => {
    const drawn = await strings(id, year, hidden)
    expect(drawn.length, 'the poster draws text').toBeGreaterThan(0)
    expect(drawn.filter((text) => /[₡$]/.test(text)), 'a currency sign').toEqual([])
    expect(drawn.filter((text) => /•{3}|···/.test(text)), 'a mask where an amount stood').toEqual([])
    expect(drawn.filter((text) => money.some((sum) => text.includes(sum))), 'a sum of money').toEqual([])
  })

  it('still prints the amounts of the year when they are shown', async () => {
    const drawn = (await Promise.all(STORY_IDS.map((id) => strings(id, year, DEFAULT_POSTER_OPTIONS)))).flat()
    expect(drawn).toContain(formatColones(year.totals.spent.totalCrc).replace(/[\u00a0\u202f]/g, ' '))
    expect(drawn.filter((text) => text.includes('₡')).length).toBeGreaterThan(30)
  })

  it('refuses to draw a sum that reaches the canvas anyway', () => {
    const quiet = new Poster(canvas().ctx, { style: {} } as HTMLElement, hidden, year.year)
    expect(() => quiet.text(`Gastaste ${formatColones(912_400)}.`, { y: 0 })).toThrow(/amounts hidden/)
    expect(() => quiet.text(formatMoney(512, 'USD'), { y: 0 })).toThrow(/amounts hidden/)
    expect(() => quiet.text('17% · 58 pedidos · 3,8×', { y: 0 })).not.toThrow()
    const shown = new Poster(canvas().ctx, { style: {} } as HTMLElement, DEFAULT_POSTER_OPTIONS, year.year)
    expect(() => shown.text(formatColones(912_400), { y: 0 })).not.toThrow()
  })

  it('draws a name that looks like a sum, whole, and still refuses a sum beside it', async () => {
    const bySpend = (year.merchants?.bySpend ?? []).map((merchant, index) => (index === 0 ? { ...merchant, name: 'Todo a $5' } : merchant))
    const named: WrappedData = { ...year, merchants: year.merchants && { ...year.merchants, bySpend } }
    expect(bySpend.length).toBeGreaterThan(0)
    const drawn = await strings('top-merchants', named, hidden)
    expect(drawn.join('\n').toLocaleLowerCase('es')).toContain('todo a $5')

    const quiet = new Poster(canvas().ctx, { style: {} } as HTMLElement, hidden, named.year, signedNames(named))
    expect(quiet.prose('Todo a $5 se repite cada semana.')).not.toBeNull()
    expect(() => quiet.text(`En Todo a $5 gastaste ${formatMoney(512, 'USD')}.`, { y: 0 })).toThrow(/amounts hidden/)
    expect(() => quiet.sticker(formatColones(5), { x: 0, y: 0 })).toThrow(/amounts hidden/)
  })
})

describe('the description of a poster', () => {
  const all: PosterOptions = { hideAmounts: false, hideDescriptions: false, hideNames: false }
  const stories = STORIES.map((story) => [story.id, story] as const)
  const money = sums(year)

  it('covers every story', () => {
    expect(STORIES.map((story) => story.id)).toEqual([...STORY_IDS])
  })

  // The snapshot is what `describe(data)` returned before descriptions followed the switches.
  it.each(stories)('%s reads as the story does when everything is shown', (_id, story) => {
    expect(story.describe(sampleWrapped, shownWith(all, sampleWrapped))).toMatchSnapshot()
    expect(story.describe(sampleWrapped)).toBe(story.describe(sampleWrapped, shownWith(all, sampleWrapped)))
  })

  it.each(stories)('%s names no sum when amounts are hidden', (_id, story) => {
    const text = story.describe(year, shownWith({ ...all, hideAmounts: true }, year)).replace(/[\u00a0\u202f]/g, ' ')
    expect(text.length).toBeGreaterThan(0)
    expect(text).not.toMatch(/[₡$]/)
    expect(money.filter((sum) => text.includes(sum))).toEqual([])
    // No hole where a sum stood: no stray space or orphaned punctuation, no value printed as `null`.
    expect(text).not.toMatch(/null|undefined|\s{2}|\s[.,;:]|[:,;]\s*\.|^\s|\s$/)
  })

  it('leaves out the names and the memos the picture hides, and nothing else', () => {
    const describeAs = (id: string, options: PosterOptions) => STORIES.find((story) => story.id === id)?.describe(year, shownWith(options, year)) ?? ''
    const nameless = describeAs('people', { ...all, hideNames: true })
    const senders = year.people?.senders ?? []
    expect(senders.length).toBeGreaterThan(0)
    for (const sender of senders) expect(nameless).not.toContain(sender.name)
    expect(nameless).toContain(formatColones(senders[0].total.totalCrc))

    const memos = year.sinpe?.memos ?? []
    expect(memos.length).toBeGreaterThan(0)
    const unquoted = describeAs('sinpe', { ...all, hideDescriptions: true })
    for (const memo of memos) expect(unquoted).not.toContain(memo.detail)
    expect(unquoted).toContain(formatColones(year.sinpe?.sent.totalCrc ?? 0))
  })
})
