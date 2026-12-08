import type { CSSProperties } from 'react'
import { formatColones } from '../../format'
import { At, FittedBlock, Sticker, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import { NameBlock } from '../top-merchant/NameBlock'
import type { StoryProps } from '../types'
import { dateLines, nameSizes, ROUTE, stops, stopY, tag, TEASER } from './copy'
import './big-night.css'

/** When the route line starts drawing, and the seconds it takes from one stop to the next. */
const ROUTE_AT = 3.4
const LEG = 0.5

export function BigNight({ data }: StoryProps) {
  const night = data.bigNight
  const names = night ? stops(night) : []
  const count = names.length
  const last = ROUTE_AT + LEG * Math.max(0, count - 1)
  const story = useStoryTimeline({ settle: last + 2.4 }, (tl, at) => {
    const { ease } = at.motion
    at.show('.night-date', at.reveal)
    at.stretch('.night-date [data-fit-line]', at.reveal)
    at.kick(at.reveal)

    // The line runs down the route; each stop fills and names itself as the line reaches it.
    tl.fromTo('.night-line', { scaleY: 0 }, { scaleY: 1, duration: last - ROUTE_AT || 0.001, ease: 'none' }, ROUTE_AT)
    at.select('.night-stop').forEach((stop, index) => {
      const time = ROUTE_AT + index * LEG
      at.pop(stop.querySelector('.night-dot'), time)
      tl.fromTo(stop.querySelector('.night-name'), { autoAlpha: 0, x: at.cqi(6) }, { autoAlpha: 1, x: 0, duration: 0.4, ease: ease.smoothOut }, time)
    })

    // A beat of quiet after the last stop, then the bill: it pops, counts up and lands.
    at.pop('.night-total .kit-sticker', last + 0.6)
    const counted = at.count('.night-amount-live', last + 0.6, { to: night?.spentCrc ?? 0, duration: 1.2, format: formatColones, impact: false })
    at.impact('.night-total .kit-sticker', counted)
    at.fadeUp('.night-tag', counted + 0.2)
  })
  if (!night) return null

  return (
    <Story story={story} livery="speed" teaser={teaserText(data, 'big-night', TEASER)}>
      <At y={16} h={16} className="night-date">
        <FittedBlock lines={dateLines(night)} />
      </At>
      <At y={ROUTE.top} h={ROUTE.bottom - ROUTE.top} x={12} to={12} className="night-line" />
      {names.map((name, index) => (
        <At key={index} y={stopY(index, count)} x={12} className="night-stop">
          <span className="night-dot" />
          <div className="night-name" style={{ '--stops': count } as CSSProperties}>
            <NameBlock text={name} sizes={nameSizes(count)} />
          </div>
        </At>
      ))}
      <At y={ROUTE.sticker} x={20} className="night-total">
        <Sticker tone="accent" size="lead">
          {/* The final amount holds the width while the live one counts. */}
          <span className="night-amount">
            <span className="night-amount-size">{formatColones(night.spentCrc)}</span>
            <span className="night-amount-live">{formatColones(night.spentCrc)}</span>
          </span>
        </Sticker>
        <Tag className="night-tag">{tag(night)}</Tag>
      </At>
    </Story>
  )
}
