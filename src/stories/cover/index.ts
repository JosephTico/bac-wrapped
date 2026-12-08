import type { StoryDefinition } from '../types'
import { headline, subline } from './copy'
import { Cover } from './Cover'

export const cover: StoryDefinition = {
  id: 'cover',
  duration: 5,
  theme: 'fluor',
  available: () => true,
  describe: (data) => `${headline(data)}. ${subline(data)}`,
  Component: Cover,
  poster(poster, data) {
    poster.background()
    const gutter = 96
    poster.text(`BAC Wrapped ${data.year}`, { x: gutter, y: 160, size: 48, font: 'mono', weight: 700 })
    const title = poster.text(headline(data), {
      x: gutter,
      y: 560,
      size: 200,
      minSize: 96,
      maxLines: 4,
      font: 'display',
      weight: 900,
      lineHeight: 0.95,
    })
    poster.text(subline(data), { x: gutter, y: title.bottom + 64, size: 56, minSize: 40, maxLines: 4, lineHeight: 1.3 })
  },
}
