import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { boards } from './copy'
import { front } from './front'

const BOARD_COLOURS = {
  cream: ['--vinyl-cream', '--vinyl-plum'],
  fluor: ['--vinyl-fluor', '--vinyl-plum'],
  plum: ['--vinyl-plum', '--vinyl-fluor'],
} as const

/** The board in front when the share sheet opened, alone and level. */
export function poster(poster: Poster, data: WrappedData): void {
  const list = boards(data)
  // An observation is a sentence somebody else wrote: one that names a sum is passed over for the first that does not.
  const board = [list[Math.min(front.index, list.length - 1)], ...list].find((candidate) => candidate !== undefined && poster.prose(candidate.text) !== null)
  poster.background()
  poster.livery('chevron')
  if (!board) return poster.footer()
  const { ctx } = poster
  const pad = poster.cqi(5)
  const width = poster.width - 2 * poster.gutter
  const size = poster.size('title')
  const style = { maxWidth: width - 2 * pad, size, font: 'display', weight: 800, lineHeight: 1.12 } as const
  poster.background()
  poster.livery('chevron')

  const lines = poster.text(board.text, { ...style, x: -99999, y: -99999 }).lines.length
  const height = lines * size * 1.12 + 2 * pad
  const top = poster.cqb(46) - height / 2
  const [ground, ink] = BOARD_COLOURS[board.tone]
  ctx.fillStyle = poster.color(ground)
  ctx.beginPath()
  ctx.roundRect(poster.gutter, top, width, height, poster.cqi(3.2))
  ctx.fill()
  poster.text(board.text, { ...style, x: poster.gutter + pad, y: top + pad, color: ink })

  if (board.forecast) {
    const year = String(data.year + 1)
    // Plum on the light boards, fluor on the plum one: the guava theme's accent pair either way.
    const tone = board.tone === 'plum' ? 'fluor' : 'accent'
    const sticker = poster.sticker(year, { x: -99999, y: -99999, size: 'lead', tone })
    poster.sticker(year, { x: poster.gutter + width - poster.cqi(4) - sticker.width, y: top - sticker.height * 0.55, size: 'lead', tone })
  }
  poster.footer()
}
