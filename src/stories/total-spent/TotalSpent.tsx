import { formatColones } from '../../format'
import { At, FittedBlock, Line, Placard, Sticker, Story, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { lines, note, REACTIONS, stickers, TEASER, unitLine } from './copy'
import './total-spent.css'

/** When each leg of the count lands, the share of the total it lands on, and how hard it hits. */
const MILESTONES = [
  { at: 3.9, share: 0.1, hit: 0.4 },
  { at: 5.5, share: 0.35, hit: 0.7 },
  { at: 7.3, share: 0.7, hit: 1.2 },
  { at: 10.2, share: 1, hit: 1.6 },
] as const
/** How long the figure rests on a milestone before the next leg starts. */
const HOLD = 0.4
/** The supporting lines wait for the final figure to land and ring out. */
const AFTER = MILESTONES[3].at + 0.7

export function TotalSpent({ data }: StoryProps) {
  const total = data.totals.spent.totalCrc
  const story = useStoryTimeline({ settle: AFTER + 1.7, livery: 'manual' }, (tl, at) => {
    const { ease } = at.motion
    at.draw(0.2, '[data-livery-set="0"][data-livery-band="pin"]')
    at.show('.total-figure', at.reveal)

    // Each milestone draws one more piece of livery; the first only has the pinstripe to kick.
    const bands = [null, '[data-livery-set="0"][data-livery-band="medium"]', '[data-livery-set="0"][data-livery-band="thick"]', '[data-livery-set="1"]']
    const reactions = at.select('.total-reaction')
    MILESTONES.forEach((milestone, index) => {
      const start = index === 0 ? at.reveal : MILESTONES[index - 1].at + HOLD
      const last = index === MILESTONES.length - 1
      at.count('.total-figure [data-fit-line]', start, {
        from: index === 0 ? 0 : total * MILESTONES[index - 1].share,
        to: total * milestone.share,
        duration: milestone.at - start,
        format: formatColones,
        // Only the last leg crawls and hangs before it lands; the hit is ours, louder each time.
        buildUp: last,
        impact: false,
      })
      at.impact('.total-figure', milestone.at, milestone.hit)
      // The old word rolls up 6cqb; the new one lands.
      if (index > 0) tl.to(reactions[index - 1], { y: -at.cqb(6), autoAlpha: 0, duration: 0.25, ease: 'power2.in' }, milestone.at - 0.1)
      tl.fromTo(reactions[index], { autoAlpha: 0, scale: 1.5 }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: ease.snap }, milestone.at)
      const band = bands[index]
      if (band) at.draw(milestone.at, band)
    })
    at.drop('.total-reaction-board', MILESTONES[3].at - 0.1)

    at.fadeUp('.total-unit', AFTER)
    at.pop('.total-stickers .kit-sticker', AFTER + 0.3, { stagger: 0.08 })
    at.fadeUp('.total-line', AFTER + 0.7, { stagger: 0.3 })
    at.fadeUp('.total-note', AFTER + 1.3)
  })
  const rate = note(data)

  return (
    <Story story={story} livery="chevron" liverySets={2} teaser={teaserText(data, 'total-spent', TEASER)} align="center">
      <At y={27} h={8} className="total-reactions">
        <span className="total-reaction" data-level="1">
          {REACTIONS[0]}
        </span>
        <span className="total-reaction" data-level="2">
          {REACTIONS[1]}
        </span>
        <span className="total-reaction" data-level="3">
          {REACTIONS[2]}
        </span>
        <div className="total-reaction" data-level="4">
          <Placard tone="accent" className="total-reaction-board" />
          <FittedBlock lines={[REACTIONS[3]]} align="center" />
        </div>
      </At>
      <At y={38} h={14} className="total-figure">
        <FittedBlock lines={[formatColones(total)]} size="figure" align="center" />
      </At>
      <At y={55} className="total-unit">
        <Line>{unitLine(data)}</Line>
      </At>
      <At y={61} className="total-stickers">
        {stickers(data).map((amount) => (
          <Sticker key={amount} size="lead">
            {amount}
          </Sticker>
        ))}
      </At>
      {lines(data).map(([amount, rest], index) => (
        <At key={rest} y={69 + index * 5} className="total-line">
          <Line>
            {amount}
            {rest}
          </Line>
        </At>
      ))}
      {rate && (
        <At y={81} className="total-note">
          <Line size="note">{rate}</Line>
        </At>
      )}
    </Story>
  )
}
