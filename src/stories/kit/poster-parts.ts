import type { Box, Poster, PosterFont, PosterSize } from '../../share/poster'

/**
 * The poster's `NameBlock`: draws `text` as a fitted block at the first of
 * `sizes` whose lines fit `box` without squeezing a word below the narrowest
 * width, hung from the top of the box, centred in it or set on its foot.
 */
export function posterName(
  poster: Poster,
  text: string,
  box: Box,
  sizes: readonly PosterSize[],
  options: { color?: string; valign?: 'start' | 'center' | 'end' } = {},
): { bottom: number } {
  const { ctx } = poster
  const words = text.split(' ')
  const squeezed = (size: PosterSize) => {
    const px = poster.size(size)
    ctx.save()
    ctx.font = `900 ${px}px ${poster.family('display')}`
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${px * -0.02}px`
    // Without a width axis the poster narrows a line by scaling it to half.
    let narrowest = 0.5
    if ('fontStretch' in ctx) {
      ctx.fontStretch = 'ultra-condensed'
      narrowest = 1
    }
    const over = words.some((word) => ctx.measureText(word).width * narrowest > box.width + 0.5)
    ctx.restore()
    return over
  }
  // Drawn far off the canvas first: `fitted` reports where its last line ends.
  const heightAt = (size: PosterSize) => poster.fitted([text], { x: -99999, y: 0, width: box.width, size }).bottom
  let size = sizes[0]
  let height = 0
  for (const candidate of sizes) {
    size = candidate
    height = heightAt(candidate)
    if (height <= box.height + 1 && !squeezed(candidate)) break
  }
  const free = Math.max(0, box.height - height)
  const y = box.y + (options.valign === 'center' ? free / 2 : options.valign === 'end' ? free : 0)
  return poster.fitted([text], { x: box.x, y, width: box.width, size, color: options.color })
}

/** The two holes at the top corners of a board that turns over, as in the kit's placard. */
export function posterHoles(poster: Poster, box: Box): void {
  const { ctx } = poster
  const radius = poster.cqi(1)
  const inset = poster.cqi(3.2)
  ctx.fillStyle = poster.color('--color-bg')
  for (const x of [box.x + inset, box.x + box.width - inset]) {
    ctx.beginPath()
    ctx.arc(x, box.y + inset, radius, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** One line in Anybody 800 at 75% width: an amount at the end of a row. Returns its width. */
export function posterAmount(poster: Poster, text: string, options: { end: number; middle: number; size: PosterSize; color: string }): number {
  const { ctx } = poster
  ctx.save()
  ctx.font = `800 ${poster.size(options.size)}px ${poster.family('display')}`
  if ('fontStretch' in ctx) ctx.fontStretch = 'condensed'
  ctx.fillStyle = poster.color(options.color)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(text).width
  ctx.fillText(text, options.end, options.middle)
  ctx.restore()
  return width
}

/**
 * Runs `draw` with the tracking of the kit's labels (`--tracking-label`, on
 * `.kit-tag` and on mono captions), which `poster.text` does not set, and
 * returns what it returns.
 */
export function posterTracked<T>(poster: Poster, size: number, draw: () => T): T {
  const { ctx } = poster
  ctx.save()
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${size * 0.04}px`
  const drawn = draw()
  ctx.restore()
  return drawn
}

/**
 * Px to add to the `y` given to `poster.text` so a line sits where CSS sets
 * it in a line box of `lineHeight`. Canvas hangs the text from the top of its
 * em box; CSS centres the font's ascent and descent in the line box.
 */
export function posterLineShift(poster: Poster, font: PosterFont, weight: number, size: number, lineHeight = 1.12): number {
  const { ctx } = poster
  ctx.save()
  ctx.font = `${weight} ${size}px ${poster.family(font)}`
  ctx.textBaseline = 'alphabetic'
  const metrics = ctx.measureText('H')
  const css = (size * lineHeight - (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent)) / 2 + metrics.fontBoundingBoxAscent
  // An H stands on the baseline: under a `top` baseline its descent is the distance down to it.
  ctx.textBaseline = 'top'
  const canvas = ctx.measureText('H').actualBoundingBoxDescent
  ctx.restore()
  return css - canvas
}
