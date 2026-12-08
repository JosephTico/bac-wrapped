import type { CSSProperties } from 'react'
import { formatColones } from '../../format'
import type { SubscriptionsInsight } from '../../insights/types'
import { At, FittedBlock, Line, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { EVERY_MONTH, layout, line, more, PER_MONTH, rows, TEASER } from './copy'
import './subscriptions.css'

/** Seconds between one row arriving and the next. */
const EVERY = 0.3
const COUNT = 1

export function Subscriptions({ data }: StoryProps) {
  return data.subscriptions && <View data={data} subscriptions={data.subscriptions} />
}

function View({ data, subscriptions }: StoryProps & { subscriptions: SubscriptionsInsight }) {
  const list = rows(subscriptions)
  const extra = more(subscriptions)
  const place = layout(subscriptions)
  // The last row has stopped: the figure starts from zero.
  const start = 2.6 + EVERY * list.length + 0.3
  const landed = start + COUNT
  const story = useStoryTimeline({ settle: start + 1.5, dependencies: [list.length, subscriptions.monthlyCrc] }, (tl, at) => {
    const { duration, ease } = at.motion
    const boards = at.select('.subs-row')
    // Each arrives from the end edge and stops with a detent, like a bus on schedule.
    at.show(boards, at.reveal)
    tl.fromTo(boards, { x: at.cqi(100) }, { x: 0, duration: duration.beat, ease: ease.detent, stagger: EVERY }, at.reveal)
    if (extra) at.fadeUp('.subs-more', start - 0.2)

    at.drop('.subs-figure', start - 0.15)
    at.count('.subs-figure [data-fit-line]', start, { to: subscriptions.monthlyCrc, duration: COUNT, format: formatColones })
    tl.to(boards, { opacity: 0.6, duration: 0.15, ease: 'none', yoyo: true, repeat: 1, stagger: 0.06 }, start)
    at.pop('.subs-unit', landed + 0.05)
    at.fadeUp('.subs-line', landed + 0.2)
  })
  const [amount, rest] = line(subscriptions)

  return (
    <Story story={story} livery="speed" teaser={teaserText(data, 'subscriptions', TEASER)}>
      <At y={place.top} className="subs-rows">
        {list.map((row, index) => (
          <div key={index} className="subs-row" style={{ '--subs-row': `${place.row}cqb` } as CSSProperties}>
            <div className="subs-name">
              <FittedBlock lines={[row.merchant]} size={row.size} />
            </div>
            <div className="subs-price">
              <p>
                {row.price}
                {PER_MONTH}
              </p>
              <Tag>{row.months}</Tag>
            </div>
          </div>
        ))}
      </At>
      {extra && (
        <At y={place.more} className="subs-more">
          <Tag>{extra}</Tag>
        </At>
      )}
      <At y={place.figure} className="subs-total">
        <div className="subs-figure">
          <FittedBlock lines={[formatColones(subscriptions.monthlyCrc)]} size="figure" />
        </div>
        <p className="subs-unit">{EVERY_MONTH}</p>
      </At>
      <At y={place.line} className="subs-line">
        <Line size="body">
          {amount}
          {rest}
        </Line>
      </At>
    </Story>
  )
}
