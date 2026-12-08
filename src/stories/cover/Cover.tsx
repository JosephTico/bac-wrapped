import type { StoryProps } from '../types'
import { useStory } from '../types'
import { headline, subline } from './copy'
import './cover.css'

export function Cover({ data }: StoryProps) {
  const { scope } = useStory((tl) => {
    tl.from('[data-line]', { yPercent: 40, opacity: 0, duration: 0.6, ease: 'power3.out', stagger: 0.12 })
  })

  return (
    <div ref={scope} className="cover">
      <p className="cover-kicker" data-line>
        BAC Wrapped {data.year}
      </p>
      <h2 className="cover-headline" data-line>
        {headline(data)}
      </h2>
      <p className="cover-subline" data-line>
        {subline(data)}
      </p>
    </div>
  )
}
