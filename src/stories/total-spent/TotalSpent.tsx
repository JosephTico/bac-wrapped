import { formatColones, formatCount } from '../../format'
import { At, FittedBlock, Line, Placard, Sticker, Story, Tag, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { lines, note, REACTIONS, stickers, tag, TEASER, unitParts } from './copy'
import './total-spent.css'

/** The count starts once the empty slot and its unit line have asked the question. */
const START = 3
/** The first three legs: when each lands, the share of the total, and how hard the figure punches. */
const LEGS = [
  { at: 4, share: 0.1, punch: 0.3 },
  { at: 5.4, share: 0.35, punch: 0.5 },
  { at: 6.9, share: 0.7, punch: 0.8 },
] as const
/** How long the figure rests on a milestone before the next leg starts. */
const REST = 0.35
/** The last leg: 96% of the total, a crawl, a hold one step short, the landing. */
const RUN_END = 8.5
const CRAWL_END = 9.1
const LANDED = 9.6
/** Where the crawl stops: close enough to read as the figure, short enough for the landing to show. */
const SHORT = 0.992

export function TotalSpent({ data }: StoryProps) {
  const total = data.totals.spent.totalCrc
  const [before, purchases, after] = unitParts(data)
  const story = useStoryTimeline({ settle: 12.4, livery: 'manual' }, (tl, at) => {
    const { ease } = at.motion
    // The figure and the purchases under it are one sum: every leg moves both by the same share, over the same time, with the same ease.
    const sums = [
      { target: '.total-figure [data-fit-line]', whole: total, format: formatColones },
      { target: '.total-count', whole: purchases, format: formatCount },
    ]
    const leg = (start: number, end: number, from: number, to: number, curve?: gsap.TweenVars['ease']) => {
      for (const { target, whole, format } of sums) at.count(target, start, { from: whole * from, to: whole * to, duration: end - start, format, ease: curve, buildUp: false, impact: false })
    }

    // The question: an empty slot at ₡0 with what it counts under it.
    at.draw(at.opening, '[data-livery-set="0"][data-livery-band="pin"]')
    at.show('.total-figure', at.reveal)
    at.fadeUp('.total-unit', at.reveal)

    // Each milestone swaps the reaction, adds a piece of livery and kicks it.
    const bands = [null, '[data-livery-set="0"][data-livery-band="medium"]', '[data-livery-set="0"][data-livery-band="thick"]']
    const reactions = at.select('.total-reaction')
    LEGS.forEach((milestone, index) => {
      leg(index === 0 ? START : LEGS[index - 1].at + REST, milestone.at, index === 0 ? 0 : LEGS[index - 1].share, milestone.share)
      at.punch('.total-figure', milestone.at, milestone.punch)
      at.kick(milestone.at, undefined, 0.5 + index * 0.25)
      // The old word rolls up 6cqb; the new one lands.
      if (index > 0) tl.to(reactions[index - 1], { y: -at.cqb(6), autoAlpha: 0, duration: 0.25, ease: 'power2.in' }, milestone.at - 0.1)
      tl.fromTo(reactions[index], { autoAlpha: 0, scale: 1.5 }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: ease.snap }, milestone.at)
      const band = bands[index]
      if (band) at.draw(milestone.at, band)
    })
    at.nudge(LEGS[2].at, 0.8)

    // The run to 96%, the crawl, then nothing but the livery until the landing.
    leg(LEGS[2].at + REST, RUN_END, LEGS[2].share, 0.96)
    leg(RUN_END, CRAWL_END, 0.96, SHORT, 'none')
    tl.to(reactions[2], { y: -at.cqb(6), autoAlpha: 0, duration: 0.25, ease: 'power2.in' }, CRAWL_END)
    leg(LANDED - 0.02, LANDED, SHORT, 1, 'none')

    // The impact: the strongest of the story, with the last word and the second set of bands.
    at.impact('.total-figure', LANDED, 2)
    at.draw(LANDED, '[data-livery-set="1"]')
    at.drop('.total-reaction-board', LANDED)
    tl.fromTo(reactions[3], { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.001 }, LANDED)
    at.stretch('.total-reaction [data-fit-line]', LANDED)

    // The echo, then what the figure counts and what it is made of.
    at.fadeUp('.total-tag', 10.2)
    at.pop('.total-stickers .kit-sticker', 10.7, { stagger: 0.08 })
    at.fadeUp('.total-line', 11.2, { stagger: 0.4 })
    at.fadeUp('.total-note', 12)
  })
  const rate = note(data)

  return (
    <Story story={story} livery="chevron" liverySets={2} teaser={TEASER} align="center">
      <At y={25} h={8} className="total-reactions">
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
      <At y={36} h={14} className="total-figure">
        <FittedBlock lines={[formatColones(total)]} size="figure" align="center" />
      </At>
      <At y={52} className="total-unit">
        <Line>
          {before}
          <span className="total-count">{formatCount(purchases)}</span>
          {after}
        </Line>
      </At>
      <At y={56} className="total-tag">
        <Tag>{tag(data)}</Tag>
      </At>
      <At y={61} className="total-stickers">
        {stickers(data).map((amount) => (
          <Sticker key={amount} size="lead">
            {amount}
          </Sticker>
        ))}
      </At>
      {lines(data).map(([amount, rest], index) => (
        <At key={rest} y={68 + index * 4.5} className="total-line">
          <Line>
            {amount}
            {rest}
          </Line>
        </At>
      ))}
      {rate && (
        <At y={76.5} className="total-note">
          <Line size="note">{rate}</Line>
        </At>
      )}
    </Story>
  )
}
