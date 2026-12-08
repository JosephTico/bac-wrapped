import { formatMoney, formatMoneyValue } from '../../format'
import type { ExtremesInsight } from '../../insights/types'
import { At, FittedBlock, Line, Placard, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { CLAIM, merchant, smallest, streak, tags, TEASER } from './copy'
import './biggest-purchase.css'

/** The placard falls half a second after the claim lands. */
const FALL = 3.1
/** The count: 96% by `CRAWL`, one step short by `HOLD`, and the landing. */
const COUNT = 3.9
const CRAWL = 5.7
const HOLD = 6.1
const LANDING = 6.55
const MERCHANT = 7.2

export function BiggestPurchase({ data }: StoryProps) {
  return data.extremes && <View data={data} extremes={data.extremes} />
}

function View({ data, extremes }: StoryProps & { extremes: ExtremesInsight }) {
  const { amount, currency } = extremes.biggest.money
  const foot = tags(extremes)
  const run = streak(extremes)
  // The storyboard settles at 9.7 after two lines; one of them is gone, so the story settles after the one left.
  const story = useStoryTimeline({ settle: 9.2, dependencies: [amount, currency, foot.city, run] }, (tl, at) => {
    const { ease, duration } = at.motion
    // Dollars count in cents, so the figure lands on its real decimals.
    const minor = currency === 'USD' ? 100 : 1
    const total = amount * minor
    const figure = '.biggest-figure [data-fit-line]'
    const leg = { format: (value: number) => formatMoney(value / minor, currency), buildUp: false, impact: false }

    at.land('.biggest-claim [data-fit-line]', at.reveal)

    // The placard falls from above the frame, tilted, and straightens as it lands. It asks the
    // question: a figure at zero, no merchant, the date alone.
    at.count(figure, FALL, { ...leg, to: 0, duration: 0.01 })
    at.show('.biggest-placard', FALL)
    tl.fromTo('.biggest-placard', { y: -at.cqb(62) }, { y: 0, duration: 0.45, ease: ease.roll }, FALL)
    tl.fromTo('.biggest-placard', { rotation: -3 }, { rotation: 0, duration: duration.beat, ease: ease.detent }, FALL + 0.35)
    at.nudge(FALL + 0.45, 0.6)

    at.count(figure, COUNT, { ...leg, to: total * 0.96, duration: CRAWL - COUNT })
    at.count(figure, CRAWL, { ...leg, from: total * 0.96, to: total * 0.992, duration: HOLD - CRAWL, ease: 'none' })
    at.count(figure, LANDING - 0.02, { ...leg, from: total * 0.992, to: total, duration: 0.02, ease: 'none' })
    // Strength 2: the punch to 1.14 and the 1.2cqb nudge.
    at.impact(figure, LANDING, 2)

    at.show('.biggest-merchant', MERCHANT)
    at.stretch('.biggest-merchant [data-fit-line]', MERCHANT)
    at.impact('.biggest-merchant', MERCHANT + duration.beat, 0.5)
    if (foot.city) at.show('.biggest-city', MERCHANT)

    // Small and fast, from the start edge.
    at.show('.biggest-small', 8)
    tl.fromTo('.biggest-small', { x: -at.cqi(100) }, { x: 0, duration: duration.fast, ease: ease.smoothOut }, 8)
    if (run) at.fadeUp('.biggest-streak', 8.7)
  })
  const name = merchant(extremes)

  return (
    <Story story={story} livery="arc" className="biggest" teaser={teaserText(data, 'biggest-purchase', TEASER)}>
      <At y={13} to={86} className="biggest-claim">
        <FittedBlock lines={CLAIM} />
      </At>
      <At y={27} h={29} to={86} className="biggest-placard">
        <Placard className="biggest-board">
          <div className="biggest-figure">
            <FittedBlock lines={[formatMoneyValue(extremes.biggest.money)]} size="mega" />
          </div>
          <div className="biggest-merchant">
            <FittedBlock lines={[name.text]} size={name.size} />
          </div>
          <div className="biggest-foot" data-stacked={foot.stacked || undefined}>
            <Tag>{foot.date}</Tag>
            {foot.city && <Tag className="biggest-city">{foot.city}</Tag>}
          </div>
        </Placard>
      </At>
      <At y={60} className="biggest-under">
        <p className="biggest-small" data-tone="accent">
          {smallest(extremes).join('')}
        </p>
        {run && (
          <Line size="body" className="biggest-streak">
            {run}
          </Line>
        )}
      </At>
    </Story>
  )
}
