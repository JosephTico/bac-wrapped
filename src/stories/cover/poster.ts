import type { WrappedData } from '../../insights/types'
import type { Poster } from '../../share/poster'
import { blockLines, line, tag } from './copy'

export function poster(poster: Poster, data: WrappedData): void {
  const [first, second, year] = blockLines(data)
  poster.background()
  poster.livery('sweep')
  poster.fitted([first, second, { text: year, size: 'mega' }], { y: poster.cqb(20) })
  const { bottom } = poster.text(line(data), { y: poster.cqb(62), size: 'lead' })
  poster.tag(tag(data), { y: Math.max(poster.cqb(67), bottom + poster.cqi(2)) })
  poster.footer()
}
