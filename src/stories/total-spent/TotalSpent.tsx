import { formatColones } from '../../format'
import { At, FittedBlock, Line, Placard, Sticker, Story, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { lines, note, REACTIONS, stickers, TEASER, unitLine } from './copy'
import './total-spent.css'

/** When each leg of the count lands, and the share of the total it lands on. */
const MILESTONES = [
  { at: 3.6, share: 0.1 },
  { at: 4.9, share: 0.35 },
  { at: 6.2, share: 0.7 },
  { at: 7.6, share: 1 },
] as const
/** How long the figure rests on a milestone before the next leg starts. */
const HOLD = 0.35

export function TotalSpent({ data }: StoryProps) {
  const total = data.totals.spent.totalCrc
  const story = useStoryTimeline({ settle: 9.5, livery: 'manual' }, (tl, at) => {
    const { ease } = at.motion
    at.draw(0.2, '[data-livery-set="0"][data-livery-band="pin"]')
    at.show('.total-figure', at.reveal)

    // Each milestone draws one more piece of livery; the first only kicks the pinstripe.
    const bands = [null, '[data-livery-set="0"][data-livery-band="medium"]', '[data-livery-set="0"][data-livery-band="thick"]', '[data-livery-set="1"]']
    const reactions = at.select('.total-reaction')
    MILESTONES.forEach((milestone, index) => {
      const start = index === 0 ? at.reveal : MILESTONES[index - 1].at + HOLD
      at.count('.total-figure [data-fit-line]', start, {
        from: index === 0 ? 0 : total * MILESTONES[index - 1].share,
        to: total * milestone.share,
        duration: milestone.at - start,
        format: formatColones,
      })
      // The old word rolls up 6cqb; the new one lands.
      if (index > 0) tl.to(reactions[index - 1], { y: -at.cqb(6), autoAlpha: 0, duration: 0.25, ease: 'power2.in' }, milestone.at - 0.1)
      tl.fromTo(reactions[index], { autoAlpha: 0, scale: 1.5 }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: ease.snap }, milestone.at)
      const band = bands[index]
      if (band) at.draw(milestone.at, band)
      at.kick(milestone.at)
    })
    at.nudge(MILESTONES[2].at, 0.8)
    at.drop('.total-reaction-board', MILESTONES[3].at - 0.1)

    at.fadeUp('.total-unit', 8)
    at.pop('.total-stickers .kit-sticker', 8.3, { stagger: 0.08 })
    at.fadeUp('.total-line', 8.7, { stagger: 0.3 })
    at.fadeUp('.total-note', 9.3)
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
