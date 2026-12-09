import { posterLineShift, posterTracked } from '../stories/kit/poster-parts'
import type { WrappedData } from '../insights/types'
import { SITE_HOST } from '../site'
import { fitBlock, type MeasuredLine } from '../stories/kit/fit'
import { fitFooter } from './footer'
import {
  clearRange,
  KEEP_OUT_MARGIN,
  liveryBlockers,
  liveryGeometry,
  MIN_CLEAR_SHARE,
  type BandKind,
  type Blocker,
  type LiveryPattern,
} from '../stories/kit/livery-paths'
import type { StoryDefinition } from '../stories/types'
import { maskName } from './mask'
import { defaultPosterOptions, type PosterOptions } from './options'
import { tabularRuns } from './tabular'
import { fitText, type FitOptions } from './text'

export const POSTER_WIDTH = 1080
export const POSTER_HEIGHT = 1920

/** A sum of money as the app prints one: `₡` anywhere, or `$` before a digit. */
const MONEY = /₡|\$\s?\d/
const REFUSED = 'A sum of money reached a poster drawn with amounts hidden'

/** A word as the guard compares it: lower case, without the punctuation or the ellipsis a line may wrap it in. */
const fold = (word: string) => word.toLocaleLowerCase('es').replace(/^[(¿¡«"]+|[.,;:!?…)»"]+$/gu, '')

/**
 * The words of the year's names that look like a sum. A shop called
 * `Todo a $5` is not a sum and nobody on this side chose its name, so the
 * amounts switch lets those words through. A name is every string the data
 * keeps under `name` or `merchant`.
 */
export function signedNames(data: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(data)) for (const item of data) signedNames(item, found)
  else if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) {
      if (typeof value !== 'string') signedNames(value, found)
      else if (key === 'name' || key === 'merchant') for (const word of value.split(/\s+/)) if (/[₡$]/.test(word)) found.add(fold(word))
    }
  }
  return found
}

/** True when `text` carries a sum outside the words of a name. */
function carriesSum(text: string, names: ReadonlySet<string>): boolean {
  if (!MONEY.test(text)) return false
  if (names.size === 0) return true
  return MONEY.test(
    text
      .split(/\s+/)
      .filter((word) => !names.has(fold(word)))
      .join(' '),
  )
}

/**
 * The last line of the amounts switch: a canvas drawn with amounts hidden
 * throws on any string that carries a sum, so a poster that forgot
 * `money()` or `prose()` fails to render instead of leaking. The words of a
 * name (`signedNames`) are the one thing it lets through.
 */
function refuseAmounts(ctx: CanvasRenderingContext2D, names: ReadonlySet<string>): void {
  for (const method of ['fillText', 'strokeText'] as const) {
    const draw = ctx[method]
    ctx[method] = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number): void {
      if (carriesSum(text, names)) throw new Error(REFUSED)
      draw.call(this, text, x, y, maxWidth)
    }
  }
}

export type PosterFont = 'display' | 'body' | 'mono'

export { DEFAULT_POSTER_OPTIONS, defaultPosterOptions, type PosterOptions } from './options'

const FONT_TOKENS: Record<PosterFont, [token: string, fallback: string]> = {
  display: ['--font-display', 'system-ui, sans-serif'],
  body: ['--font-body', 'system-ui, sans-serif'],
  mono: ['--font-mono', 'ui-monospace, monospace'],
}

/** The story type scale in cqi, as in `--story-text-*`. */
const SIZES = { note: 3.4, body: 4.4, lead: 5.6, title: 8, headline: 12, figure: 20, mega: 30 } as const
/** `.kit-tag`'s line height. */
const TAG_LEADING = 1.2
/** The signature: the name as the player's band sets it, and the type step it is drawn at. */
const SIGNATURE = 'BAC WRAPPED'
const SIGNATURE_SIZE = 'lead'
/** Where the player centres its chrome, in % of the height: the signature's capitals are centred on it. */
const SIGNATURE_Y = 7
export type PosterSize = keyof typeof SIZES | number

/** Board tones and their paired inks, as in the kit's `[data-tone]`. */
const TONES = {
  surface: ['--color-surface', '--color-on-surface'],
  accent: ['--color-accent', '--color-on-accent'],
  ground: ['--color-bg', '--color-fg'],
  'ink-on-board': ['--color-fg', '--color-bg'],
  cream: ['--vinyl-cream', '--vinyl-ink'],
  fluor: ['--vinyl-fluor', '--vinyl-ink'],
  mandarin: ['--vinyl-mandarin', '--vinyl-ink'],
  guava: ['--vinyl-guava', '--vinyl-plum'],
  sky: ['--vinyl-sky', '--vinyl-ink'],
  sun: ['--vinyl-sun', '--vinyl-ink'],
  ink: ['--vinyl-ink', '--vinyl-fluor'],
  cobalt: ['--vinyl-cobalt', '--vinyl-cream'],
  tomato: ['--vinyl-tomato', '--vinyl-cream'],
  jade: ['--vinyl-jade', '--vinyl-cream'],
} as const
export type PosterTone = keyof typeof TONES

/** The widths a canvas can ask a font for: `fontStretch` takes keywords only. */
const WIDTH_STOPS: readonly [number, CanvasFontStretch][] = [
  [50, 'ultra-condensed'],
  [62.5, 'extra-condensed'],
  [75, 'condensed'],
  [87.5, 'semi-condensed'],
  [100, 'normal'],
  [112.5, 'semi-expanded'],
  [125, 'expanded'],
  [150, 'extra-expanded'],
]
const STOPS = WIDTH_STOPS.map(([stop]) => stop)

export interface TextOptions extends Omit<FitOptions, 'maxWidth' | 'size'> {
  /** Px from the start edge. Default the gutter (6cqi). */
  x?: number
  /** Top of the first line, px. */
  y: number
  /** Default: from `x` to the end gutter. */
  maxWidth?: number
  size?: PosterSize
  font?: PosterFont
  weight?: number
  /** Line height as a multiple of the size. Default 1.12. */
  lineHeight?: number
  align?: 'start' | 'center' | 'end'
  /** A colour token such as `--color-fg`, or any CSS colour. Default `--color-fg`. */
  color?: string
}

export interface DrawnText {
  lines: string[]
  size: number
  /** Y just below the last line, for stacking the next block. */
  bottom: number
}

export interface PosterLine {
  text: string
  size?: PosterSize
  /** Widest stretch, 50–150. */
  max?: number
}

export interface FittedOptions {
  /** Top of the first line's capitals, px. */
  y: number
  x?: number
  /** Width every line spans. Default: gutter to gutter. */
  width?: number
  size?: PosterSize
  weight?: number
  color?: string
  /** A sentence: break it where it reads best. */
  free?: boolean
  align?: 'start' | 'center'
  /** Gap between lines, px. Default 2.2cqi, as in the story. */
  gap?: number
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The 1080×1920 share image. It is the story's settled composition drawn
 * again with the same tokens: positions are the storyboard's percentages
 * through `cqi()` / `cqb()`, colours and fonts resolve under the story's
 * theme. Draw with `ctx` directly for anything the helpers do not cover.
 */
export class Poster {
  readonly width = POSTER_WIDTH
  readonly height = POSTER_HEIGHT
  /** The gutter, 6cqi. */
  readonly gutter = POSTER_WIDTH * 0.06
  readonly ctx: CanvasRenderingContext2D
  readonly options: PosterOptions
  readonly year: number
  readonly #probe: HTMLElement
  /** False where the canvas cannot ask for a font width: lines are scaled instead. */
  readonly #widthAxis: boolean
  /** The keep-out zone of every livery drawn so far. */
  readonly #blockers: Blocker[] = []
  /** The advance of a tabular figure of the sticker face, in em; read once. */
  #figure: number | undefined
  /** Words of names that look like a sum, which the amounts switch lets through. */
  readonly #names: ReadonlySet<string>

  constructor(ctx: CanvasRenderingContext2D, probe: HTMLElement, options: PosterOptions, year: number, names: ReadonlySet<string> = new Set()) {
    this.ctx = ctx
    this.options = options
    this.year = year
    this.#probe = probe
    this.#names = names
    this.#widthAxis = 'fontStretch' in ctx
    if (options.hideAmounts) refuseAmounts(ctx, names)
  }

  /** `n`% of the poster's inline size, in px: the storyboard's x and every cqi length. */
  cqi(value: number): number {
    return (this.width * value) / 100
  }

  /** `n`% of the poster's block size, in px: the storyboard's y. */
  cqb(value: number): number {
    return (this.height * value) / 100
  }

  /** A step of the story type scale, in px. */
  size(size: PosterSize): number {
    return typeof size === 'number' ? size : this.cqi(SIZES[size])
  }

  /** Resolves a colour token (`--color-accent`) or any CSS colour to a canvas colour. */
  color(value: string): string {
    this.#probe.style.color = value.startsWith('--') ? `var(${value})` : value
    return getComputedStyle(this.#probe).color
  }

  /** The font family a token resolves to under the story's theme. */
  family(font: PosterFont): string {
    const [token, fallback] = FONT_TOKENS[font]
    return getComputedStyle(this.#probe).getPropertyValue(token).trim() || fallback
  }

  /**
   * A formatted amount, or null when amounts are hidden. Hidden means absent:
   * no sign, no dots, no hole where it stood, so the caller lays the poster
   * out without it. Every amount goes through here, and a canvas drawn with
   * amounts hidden refuses any that did not (`refuseAmounts`).
   */
  money(formatted: string): string | null {
    return this.options.hideAmounts ? null : formatted
  }

  /**
   * Text somebody else wrote (the engine's sentences, the AI's, a memo a
   * person typed), which may carry a sum: null when it does and amounts are
   * hidden, so the caller leaves it out whole.
   */
  prose(text: string): string | null {
    return this.options.hideAmounts && carriesSum(text, this.#names) ? null : text
  }

  /** A person's name, or dots of the same shape when names are hidden. Every name of a person goes through here. */
  name(text: string): string {
    return maskName(text, this.options.hideNames)
  }

  /** Fills the whole surface; defaults to the theme's board colour. */
  background(color = '--color-bg'): void {
    this.ctx.fillStyle = this.color(color)
    this.ctx.fillRect(0, 0, this.width, this.height)
  }

  /**
   * The livery, fully drawn. `bands` limits it to some of thick, medium, pin.
   * `stripes` replaces one or both of the theme's stripe colours, for a story
   * that overrides them in its stylesheet (a token or any CSS colour).
   */
  livery(pattern: LiveryPattern, options: { sets?: 1 | 2; bands?: readonly BandKind[]; stripes?: { a?: string; b?: string } } = {}): void {
    const { ctx } = this
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const geometry = liveryGeometry(pattern, this.width, this.height, options.sets)
    this.#blockers.push(...liveryBlockers(geometry, this.cqi(KEEP_OUT_MARGIN)))
    for (const band of geometry.bands) {
      if (options.bands && !options.bands.includes(band.kind)) continue
      ctx.lineWidth = band.width
      ctx.strokeStyle = this.color(band.stripe === 'a' ? (options.stripes?.a ?? '--color-stripe-a') : (options.stripes?.b ?? '--color-stripe-b'))
      ctx.stroke(new Path2D(band.d))
    }
    ctx.restore()
  }

  /**
   * Runs `draw` with the canvas turned by `degrees` (clockwise, as CSS
   * `rotate`) around the centre of `box`: a board that rests at a tilt in the
   * story is drawn at the same tilt, with everything on it.
   */
  rotated(box: Box, degrees: number, draw: () => void): void {
    const { ctx } = this
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate((degrees * Math.PI) / 180)
    ctx.translate(-x, -y)
    draw()
    ctx.restore()
  }

  /**
   * The fitted block: every line spans `width`. Uses the font's real width
   * axis where the canvas has `fontStretch` (eight stops between 50% and
   * 150%) and closes the remainder with a horizontal scale of a few percent;
   * without it the whole fit is a horizontal scale.
   */
  fitted(lines: readonly (string | PosterLine)[], options: FittedOptions): { bottom: number } {
    const { ctx } = this
    const { size = 'headline', weight = 900, color = '--color-fg', align = 'start' } = options
    let { x = this.gutter, width = this.width - 2 * x } = options
    if (options.x === undefined && options.width === undefined) {
      // Gutter to gutter on the board itself: stay clear of the livery, as the story does.
      const block = lines.reduce((sum, line) => sum + this.size((typeof line === 'string' ? undefined : line.size) ?? size) * 0.72, 0)
      ;({ x, width } = this.#clear(x, width, options.y, options.y + block + (lines.length - 1) * (options.gap ?? this.cqi(2.2))))
    }
    const gap = options.gap ?? this.cqi(2.2)
    const family = this.family('display')
    const specs = lines.map((line) => (typeof line === 'string' ? { text: line } : line))
    const px = (spec: PosterLine) => this.size(spec.size ?? size)
    const measure = (text: string, fontSize: number, stop: number) => {
      this.#font(weight, fontSize, family, this.#widthAxis ? stop : 100, true)
      const natural = ctx.measureText(text).width
      return this.#widthAxis ? natural : (natural * stop) / 100
    }
    const widths = (text: string, fontSize: number) => STOPS.map((stop) => measure(text, fontSize, stop))
    const measured = specs.map((spec): MeasuredLine => {
      const fontSize = px(spec)
      return {
        text: spec.text,
        widths: widths(spec.text, fontSize),
        words: spec.text.split(' ').map((word) => ({ text: word, widths: widths(word, fontSize) })),
        space: widths(' ', fontSize),
        free: options.free,
        max: spec.max,
      }
    })

    ctx.save()
    ctx.fillStyle = this.color(color)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    let top = options.y
    for (const line of fitBlock(measured, width, STOPS)) {
      const fontSize = px(specs[line.source]) * line.scale
      // The nearest width the canvas can ask for, then a small scale to the exact edge.
      const stop = STOPS.reduce((best, candidate) => (Math.abs(candidate - line.stretch) < Math.abs(best - line.stretch) ? candidate : best))
      const natural = measure(line.text, fontSize, stop)
      this.#font(weight, fontSize, family, this.#widthAxis ? stop : 100, true)
      const cap = ctx.measureText('H').actualBoundingBoxAscent
      const drawn = this.#widthAxis ? natural : (natural * 100) / stop
      const scale = line.fit === 'short' ? natural / drawn : width / drawn
      const lineWidth = drawn * scale
      const start = align === 'center' ? x + (width - lineWidth) / 2 : x
      ctx.save()
      ctx.translate(start, top + cap)
      ctx.scale(scale, 1)
      ctx.fillText(line.text, 0, 0)
      ctx.restore()
      top += cap + gap
    }
    ctx.restore()
    this.#resetFont()
    return { bottom: top - gap }
  }

  /** Wraps and draws a sentence from its top edge. Body font unless told otherwise. */
  text(text: string, options: TextOptions): DrawnText {
    const { y, font = 'body', weight = 400, lineHeight = 1.12, align = 'start', color = '--color-fg' } = options
    let x = options.x ?? this.gutter
    let maxWidth = options.maxWidth ?? this.width - x - this.gutter
    if (options.x === undefined && options.maxWidth === undefined) {
      ;({ x, width: maxWidth } = this.#clear(x, maxWidth, y, y + this.size(options.size ?? 'lead') * lineHeight))
    }
    const family = this.family(font)
    const ctx = this.ctx
    const measure = (line: string, size: number) => {
      ctx.font = `${weight} ${size}px ${family}`
      return ctx.measureText(line).width
    }
    const { lines, size } = fitText(text, measure, { ...options, size: this.size(options.size ?? 'lead'), maxWidth })
    ctx.font = `${weight} ${size}px ${family}`
    ctx.fillStyle = this.color(color)
    ctx.textAlign = align === 'center' ? 'center' : align === 'end' ? 'right' : 'left'
    ctx.textBaseline = 'top'
    const anchor = align === 'center' ? x + maxWidth / 2 : align === 'end' ? x + maxWidth : x
    const step = size * lineHeight
    lines.forEach((line, index) => ctx.fillText(line, anchor, y + index * step))
    return { lines, size, bottom: y + lines.length * step }
  }

  /** The part of a text box no livery band crosses; the box as given when it would lose most of its width. */
  #clear(x: number, width: number, top: number, bottom: number): { x: number; width: number } {
    const clear = clearRange(this.#blockers, { top, bottom, left: x, right: x + width })
    const free = clear.right - clear.left
    return free < width * MIN_CLEAR_SHARE ? { x, width } : { x: clear.left, width: free }
  }

  /**
   * The tag under a figure, as `.kit-tag` sets it: one Overpass Mono line at
   * note size, on a 1.2 line box, with the label tracking. `y` is the top of
   * that line box.
   */
  tag(text: string, options: Omit<TextOptions, 'font' | 'size' | 'weight' | 'lineHeight'>): DrawnText {
    const size = this.size('note')
    const y = options.y + posterLineShift(this, 'mono', 500, size, TAG_LEADING)
    const drawn = posterTracked(this, size, () => this.text(text, { ...options, y, font: 'mono', weight: 500, size: 'note', lineHeight: TAG_LEADING, maxLines: 1, minSize: size * 0.7 }))
    return { ...drawn, bottom: options.y + size * TAG_LEADING }
  }

  /** A board: flat tone, the kit's corner radius. Returns the ink that pairs with it. */
  placard(box: Box, tone: PosterTone = 'surface'): { ink: string } {
    const [ground, ink] = TONES[tone]
    const { ctx } = this
    ctx.fillStyle = this.color(ground)
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.width, box.height, this.cqi(3.2))
    ctx.fill()
    return { ink }
  }

  /**
   * A fare sticker: a pill with one amount, rank or unit in Anybody 800, its
   * digits on tabular figures as `.kit-sticker` sets them. `x` is its start
   * edge, or its centre with `align: 'center'`. `height` and `pad` are the
   * pill's height and side padding in em, for a story that tightens the
   * kit's 1.6 and 0.7 to fit a row or a cell. Returns its box.
   */
  sticker(text: string, options: { x: number; y: number; size?: PosterSize; tone?: PosterTone; align?: 'start' | 'center'; height?: number; pad?: number }): Box {
    const { ctx } = this
    // Its figures reach the canvas one by one, so the amounts switch is checked here on the whole text.
    if (this.options.hideAmounts && carriesSum(text, this.#names)) throw new Error(REFUSED)
    const { tone = 'ink-on-board', align = 'start', pad = 0.7 } = options
    const size = this.size(options.size ?? 'body')
    const [ground, ink] = TONES[tone]
    this.#font(800, size, this.family('display'), 75, false)
    const line = tabularRuns(text, (run) => ctx.measureText(run).width, this.#figureAdvance() * size)
    const width = line.width + size * 2 * pad
    const height = size * (options.height ?? 1.6)
    const x = align === 'center' ? options.x - width / 2 : options.x
    ctx.fillStyle = this.color(ground)
    ctx.beginPath()
    ctx.roundRect(x, options.y, width, height, height / 2)
    ctx.fill()
    ctx.fillStyle = this.color(ink)
    ctx.textAlign = 'center'
    // On the capitals, not on the em box: Anybody's capitals sit above its middle.
    ctx.textBaseline = 'alphabetic'
    const baseline = options.y + (height + ctx.measureText('H').actualBoundingBoxAscent) / 2
    for (const run of line.runs) ctx.fillText(run.text, x + size * pad + run.x + run.width / 2, baseline)
    this.#resetFont()
    return { x, y: options.y, width, height }
  }

  /** A canvas has no `font-variant-numeric`: the tabular advance is read from the page, in the sticker's face and width. */
  #figureAdvance(): number {
    if (this.#figure === undefined) {
      const ruler = document.createElement('span')
      ruler.textContent = '0000000000'
      ruler.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:800 100px ${this.family('display')};font-variant-numeric:tabular-nums`
      ruler.style.fontStretch = this.#widthAxis ? '75%' : '100%'
      document.body.append(ruler)
      this.#figure = ruler.getBoundingClientRect().width / 1000
      ruler.remove()
    }
    return this.#figure
  }

  /** A count as counter cells: one cell per digit, hairlines between, digits fitted to the cells. */
  counter(value: number, box: Box, color = '--color-on-surface'): void {
    const { ctx } = this
    const digits = String(Math.max(0, Math.round(value)))
    const cell = box.width / digits.length
    const lines = Array.from(digits, (digit) => digit)
    lines.forEach((digit, index) => {
      const x = box.x + index * cell
      if (index > 0) {
        ctx.fillStyle = this.color(`color-mix(in oklch, var(${color}) 22%, transparent)`)
        ctx.fillRect(x, box.y, 2, box.height)
      }
      const size = Math.min(this.size('mega'), box.height * 0.9)
      this.#font(900, size, this.family('display'), 100, false)
      // The measure below reads the digit's height from the baseline: set it here, not by the last caller.
      ctx.textBaseline = 'alphabetic'
      const metrics = ctx.measureText(digit)
      const cap = ctx.measureText('0').actualBoundingBoxAscent
      const scale = Math.min(1.5, (cell - this.cqi(3.2)) / metrics.width)
      ctx.save()
      ctx.fillStyle = this.color(color)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.translate(x + cell / 2, box.y + (box.height + cap) / 2)
      ctx.scale(scale, 1)
      ctx.fillText(digit, 0, 0)
      ctx.restore()
    })
    this.#resetFont()
  }

  /**
   * The image's signature, in the band every story leaves free for the
   * player's chrome: the name as that band sets it (Anybody 800 at 75%
   * width) with the year beside it in the regular weight, in the board's ink,
   * on the start gutter. `renderPoster` draws it on every poster after the
   * story has drawn its own. Returns the box of its capitals.
   */
  signature(): Box {
    const { ctx } = this
    const size = this.size(SIGNATURE_SIZE)
    const family = this.family('display')
    const year = String(this.year)
    // Where the canvas cannot ask for the narrow width, the lockup is squeezed to it.
    const squeeze = this.#widthAxis ? 1 : 0.75
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = this.color('--color-fg')
    this.#font(800, size, family, 75, false)
    const name = ctx.measureText(SIGNATURE)
    const capitals = name.actualBoundingBoxAscent
    const baseline = this.cqb(SIGNATURE_Y) + capitals / 2
    const gap = size * 0.28
    ctx.translate(this.gutter, baseline)
    ctx.scale(squeeze, 1)
    ctx.fillText(SIGNATURE, 0, 0)
    this.#font(400, size, family, 75, false)
    ctx.fillText(year, name.width + gap, 0)
    const width = (name.width + gap + ctx.measureText(year).width) * squeeze
    ctx.restore()
    return { x: this.gutter, y: baseline - capitals, width, height: capitals }
  }

  /**
   * The host, at the bottom end of the image on a badge of the board colour:
   * a plate just around the words, so they stay readable over any livery and
   * the livery runs on everywhere else. It does not repeat the name, which is
   * the signature's. The host is never cut: one too long for the image is set
   * smaller (`fitFooter`). Every poster ends with it except `summary`, whose
   * ticket carries the host. Call it last.
   */
  footer(): void {
    const { ctx } = this
    const width = this.width - 2 * this.gutter
    const family = this.family('mono')
    const measure = (text: string, at: number) => {
      ctx.font = `500 ${at}px ${family}`
      return ctx.measureText(text).width
    }
    const size = fitFooter(measure, { host: SITE_HOST, width, size: Math.round(this.size('note')) })
    // The words end on the gutter; the plate reaches past them on every side.
    const words = measure(SITE_HOST, size)
    const padX = size * 0.8
    const height = size * 2.1
    const centre = this.cqb(95)
    ctx.fillStyle = this.color('--color-bg')
    ctx.beginPath()
    ctx.roundRect(this.width - this.gutter - words - padX, centre - height / 2, words + 2 * padX, height, height / 2)
    ctx.fill()
    // Explicit edges: the badge is a board over the livery, so the host does not move out of its way.
    this.text(SITE_HOST, { x: this.gutter, maxWidth: width, size, maxLines: 1, y: centre - (size * 1.15) / 2, font: 'mono', weight: 500, align: 'end' })
  }

  #font(weight: number, size: number, family: string, stretch: number, tight: boolean): void {
    const { ctx } = this
    ctx.font = `${weight} ${size}px ${family}`
    if (this.#widthAxis) ctx.fontStretch = WIDTH_STOPS.find(([stop]) => stop === stretch)?.[1] ?? 'normal'
    if ('letterSpacing' in ctx) ctx.letterSpacing = tight ? `${size * -0.02}px` : '0px'
  }

  #resetFont(): void {
    if (this.#widthAxis) this.ctx.fontStretch = 'normal'
    if ('letterSpacing' in this.ctx) this.ctx.letterSpacing = '0px'
  }
}

export interface RenderOptions extends Partial<PosterOptions> {
  /** The theme the player resolved for the story, when it differs from the definition's. */
  theme?: string
}

/**
 * Draws a story's poster and encodes it as a PNG. Whatever `options` leaves
 * out falls back to the story's own defaults (`defaultPosterOptions`), so a
 * call with no switches hides what the story says is private.
 */
export async function renderPoster(story: StoryDefinition, data: WrappedData, options: RenderOptions = {}): Promise<Blob> {
  if (!story.poster) throw new Error(`Story ${story.id} has no poster`)
  const defaults = defaultPosterOptions(story)
  const posterOptions: PosterOptions = {
    hideAmounts: options.hideAmounts ?? defaults.hideAmounts,
    hideDescriptions: options.hideDescriptions ?? defaults.hideDescriptions,
    hideNames: options.hideNames ?? defaults.hideNames,
  }
  const probe = document.createElement('div')
  probe.dataset.theme = options.theme ?? story.theme
  probe.hidden = true
  document.body.append(probe)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = POSTER_WIDTH
    canvas.height = POSTER_HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D unavailable')
    const poster = new Poster(ctx, probe, posterOptions, data.year, posterOptions.hideAmounts ? signedNames(data) : undefined)
    await loadFonts(poster)
    await story.poster(poster, data, posterOptions)
    poster.signature()
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png')
    })
  } finally {
    probe.remove()
  }
}

/** Canvas never triggers a web font load, so request each token's faces first. */
async function loadFonts(poster: Poster): Promise<void> {
  const loads = (Object.keys(FONT_TOKENS) as PosterFont[]).flatMap((font) =>
    [400, 500, 700, 800, 900].map((weight) => document.fonts.load(`${weight} 40px ${poster.family(font)}`).catch(() => [])),
  )
  await Promise.all(loads)
  await document.fonts.ready
}
