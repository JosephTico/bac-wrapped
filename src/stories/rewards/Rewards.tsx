import type { RewardsInsight } from '../../insights/types'
import { At, FittedBlock, Line, Sticker, Story, Tag, useStoryTimeline } from '../kit'
import { Marquee } from '../kit/Marquee'
import type { StoryProps } from '../types'
import { beats, claim, closings, END, ESTIMATE, HEADING, layout, planRows, SHORT, TEASER } from './copy'
import './rewards.css'

export function Rewards({ data }: StoryProps) {
  return data.rewards ? <RewardsStory rewards={data.rewards} /> : null
}

function RewardsStory({ rewards }: { rewards: RewardsInsight }) {
  const { lines, figures, tag, redeemed } = claim(rewards)
  const plans = planRows(rewards)
  const closing = closings(rewards)
  const heading = redeemed && plans.length > 0
  const y = layout(figures.length)
  const beat = beats(heading, plans.length, closing.length)

  const story = useStoryTimeline({ settle: beat.settle, dependencies: [figures.length, plans.length, closing.length, heading] }, (_tl, at) => {
    // The question: the claim, and the slot the figure will live in at zero.
    at.land('.rewards-claim [data-fit-line]', at.reveal)
    at.show('.rewards-figure', at.reveal)

    // The run to 96%, the crawl, a hold one step short, the landing.
    at.select('.rewards-figure [data-fit-line]').forEach((slot, index) => {
      const { to, format } = figures[index]
      const leg = (start: number, end: number, from: number, share: number, curve?: gsap.TweenVars['ease']) =>
        at.count(slot, start, { from: to * from, to: to * share, duration: end - start, format, ease: curve, buildUp: false, impact: false })
      leg(at.reveal, at.reveal + 0.02, 0, 0, 'none')
      leg(beat.start, beat.run, 0, 0.96)
      leg(beat.run, beat.crawl, 0.96, SHORT, 'none')
      leg(beat.landed - 0.02, beat.landed, SHORT, 1, 'none')
    })
    at.impact('.rewards-figure', beat.landed, 1.7)

    // The echo, then what the figure counts and what the plans earned.
    at.fadeUp('.rewards-tag', beat.tag)
    at.fadeUp('.rewards-heading', beat.heading)
    const amounts = at.select('.rewards-amount')
    at.select('.rewards-row').forEach((row, index) => {
      const time = beat.rows + index * 0.4
      at.fadeUp(row, time)
      at.pop(amounts[index], time + 0.15)
    })
    at.fadeUp('.rewards-closing', beat.closing, { stagger: 0.4 })
  })

  return (
    <Story story={story} livery="arc" teaser={TEASER} className="rewards">
      <At y={y.claim} to={END} className="rewards-claim">
        <FittedBlock lines={lines} />
      </At>
      <At y={y.figure} to={END} className="rewards-figure">
        <FittedBlock lines={figures.map((figure) => figure.format(figure.to))} size={figures.length > 1 ? 'headline' : 'figure'} />
      </At>
      <At y={y.tag} to={END} className="rewards-tag">
        <Tag>{tag}</Tag>
      </At>
      <At y={y.rows} to={END} className="rewards-flow">
        {heading && (
          <div className="rewards-heading">
            <Line size="body">{HEADING}</Line>
            <Tag>{ESTIMATE}</Tag>
          </div>
        )}
        {plans.map((plan) => (
          <div key={plan.key} className="rewards-row">
            <Line className="rewards-plan">
              <Marquee>{plan.name}</Marquee>
            </Line>
            <Sticker className="rewards-amount">{plan.amount}</Sticker>
            {plan.note && (
              <Line size="note" className="rewards-note">
                {plan.note}
              </Line>
            )}
          </div>
        ))}
        {closing.length > 0 && (
          <div className="rewards-closings">
            {closing.map((line) => (
              <Line key={line} size="body" className="rewards-closing">
                {line}
              </Line>
            ))}
          </div>
        )}
      </At>
    </Story>
  )
}
