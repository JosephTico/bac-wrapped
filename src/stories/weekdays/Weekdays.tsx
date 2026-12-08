import type { CSSProperties } from 'react'
import type { WeekdayInsight } from '../../insights/types'
import { At, FittedBlock, Line, Story, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { CLAIM, columns, COLUMNS_HEIGHT, COLUMNS_TOP, dayName, TEASER, weekendLine } from './copy'
import './weekdays.css'

/** The busiest day takes its colour and the impact; its name lands above. */
const REVEAL = 3.6

export function Weekdays({ data }: StoryProps) {
  return data.weekdays && <View data={data} weekdays={data.weekdays} />
}

function View({ data, weekdays }: StoryProps & { weekdays: WeekdayInsight }) {
  const story = useStoryTimeline({ settle: 5.3 }, (tl, at) => {
    const { duration, ease } = at.motion
    const hot = at.select('.weekdays-column[data-busiest]')
    tl.fromTo('.weekdays-column', { '--grow': 0 }, { '--grow': 1, duration: duration.beat, ease: ease.detent, stagger: 0.07 }, at.reveal)
    tl.fromTo('.weekdays-count', { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.quick, ease: 'none', stagger: 0.07 }, at.reveal + 0.4)
    at.fadeUp('.weekdays-letter', at.reveal, { stagger: 0.07 })

    tl.fromTo(hot, { '--hot': 0 }, { '--hot': 1, duration: duration.quick, ease: 'none' }, REVEAL)
    at.impact(hot, REVEAL)
    at.land('.weekdays-day [data-fit-line]', REVEAL)
    at.fadeUp('.weekdays-claim', 4.1)
    at.fadeUp('.weekdays-line', 4.7)
  })
  const list = columns(weekdays)

  return (
    <Story story={story} livery="sweep" teaser={teaserText(data, 'weekdays', TEASER)}>
      {/* The claim hangs from the name, whatever height the name takes. */}
      <At y={14} className="weekdays-head">
        <div className="weekdays-day">
          <FittedBlock lines={[dayName(weekdays)]} size="mega" />
        </div>
        <div className="weekdays-claim">
          <Line>{CLAIM}</Line>
        </div>
      </At>
      <At y={COLUMNS_TOP} h={COLUMNS_HEIGHT} className="weekdays-columns">
        {list.map((column) => (
          <div key={column.letter} className="weekdays-column" data-busiest={column.busiest || undefined} style={{ '--h': `${column.height}cqb` } as CSSProperties}>
            <span className="weekdays-count">{column.count}</span>
          </div>
        ))}
      </At>
      <At y={62} className="weekdays-letters">
        {list.map((column) => (
          <span key={column.letter} className="weekdays-letter">
            {column.letter}
          </span>
        ))}
      </At>
      {/* Above the sweep livery, which climbs toward the end edge. */}
      <At y={66} to={86} className="weekdays-line">
        <Line size="body">{weekendLine(weekdays)}</Line>
      </At>
    </Story>
  )
}
