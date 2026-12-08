import type { WrappedData } from '../insights/types'
import type { StoryDefinition } from '../stories/types'
import { fitText, type FitOptions } from './text'

export const POSTER_WIDTH = 1080
export const POSTER_HEIGHT = 1920

export type PosterFont = 'display' | 'body' | 'mono'

const FONT_TOKENS: Record<PosterFont, [token: string, fallback: string]> = {
  display: ['--font-display', 'system-ui, sans-serif'],
  body: ['--font-body', 'system-ui, sans-serif'],
  mono: ['--font-mono', 'ui-monospace, monospace'],
}

export interface TextOptions extends Omit<FitOptions, 'maxWidth'> {
  x: number
  /** Top of the first line. */
  y: number
  /** Defaults to the poster width minus `x` on both sides. */
  maxWidth?: number
  font?: PosterFont
  weight?: number
  /** Line height as a multiple of the fitted size. Default 1.1. */
  lineHeight?: number
  align?: CanvasTextAlign
  /** A colour token such as `--color-fg`, or any CSS colour. Default `--color-fg`. */
  color?: string
}

export interface DrawnText {
  lines: string[]
  size: number
  /** Y just below the last line, for stacking the next block. */
  bottom: number
}

/**
 * A 1080×1920 drawing surface for share images. Colours and fonts come from
 * the design tokens of the story's `[data-theme]`; draw with `ctx` directly
 * for anything the helpers do not cover.
 */
export class Poster {
  readonly width = POSTER_WIDTH
  readonly height = POSTER_HEIGHT
  readonly ctx: CanvasRenderingContext2D
  readonly #probe: HTMLElement

  constructor(ctx: CanvasRenderingContext2D, probe: HTMLElement) {
    this.ctx = ctx
    this.#probe = probe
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

  /** Fills the whole surface; defaults to the theme background. */
  background(color = '--color-bg'): void {
    this.ctx.fillStyle = this.color(color)
    this.ctx.fillRect(0, 0, this.width, this.height)
  }

  /** Fits, wraps and draws text from its top edge. */
  text(text: string, options: TextOptions): DrawnText {
    const { x, y, font = 'body', weight = 400, lineHeight = 1.1, align = 'left', color = '--color-fg' } = options
    const maxWidth = options.maxWidth ?? this.width - x * 2
    const family = this.family(font)
    const ctx = this.ctx
    const measure = (line: string, size: number) => {
      ctx.font = `${weight} ${size}px ${family}`
      return ctx.measureText(line).width
    }
    const { lines, size } = fitText(text, measure, { ...options, maxWidth })
    ctx.font = `${weight} ${size}px ${family}`
    ctx.fillStyle = this.color(color)
    ctx.textAlign = align
    ctx.textBaseline = 'top'
    const anchor = align === 'center' ? x + maxWidth / 2 : align === 'right' || align === 'end' ? x + maxWidth : x
    const step = size * lineHeight
    lines.forEach((line, index) => ctx.fillText(line, anchor, y + index * step))
    return { lines, size, bottom: y + lines.length * step }
  }
}

/** Draws a story's poster and encodes it as a PNG. */
export async function renderPoster(story: StoryDefinition, data: WrappedData): Promise<Blob> {
  if (!story.poster) throw new Error(`Story ${story.id} has no poster`)
  const probe = document.createElement('div')
  probe.dataset.theme = story.theme
  probe.hidden = true
  document.body.append(probe)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = POSTER_WIDTH
    canvas.height = POSTER_HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D unavailable')
    const poster = new Poster(ctx, probe)
    await loadFonts(poster)
    await story.poster(poster, data)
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
    [400, 700, 900].map((weight) => document.fonts.load(`${weight} 40px ${poster.family(font)}`).catch(() => [])),
  )
  await Promise.all(loads)
  await document.fonts.ready
}
