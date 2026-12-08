import { At, Counter, FittedBlock, Line, Placard, rollDuration, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { CLAIM, lines, tag, TEASER } from './copy'
import './purchases.css'

/** The cells start spinning once the claim has asked its question under them. */
const ROLL_AT = 3.4

export function Purchases({ data }: StoryProps) {
  const count = data.totals.purchases
  // The figure lands when the first digit locks; everything after waits for it.
  const landed = ROLL_AT + rollDuration(String(count).length)
  const story = useStoryTimeline({ settle: landed + 2.2 }, (_, at) => {
    at.drop('.purchases-placard', at.reveal)
    // The question first: the claim arrives under a board of blank cells.
    at.land('.purchases-claim [data-fit-line]', 3)
    at.show(at.select('[data-cell-strip]'), ROLL_AT)
    at.roll('[data-counter]', ROLL_AT, { impact: false })
    // The storyboard's impact: a punch to 1.12 and a 1cqb nudge.
    at.impact('.purchases-placard .kit-placard', landed, 1.7)
    at.fadeUp('.purchases-tag', landed + 0.6)
    at.fadeUp('.purchases-line', landed + 1.1, { stagger: 0.5 })
  })
  const [first, second] = CLAIM

  return (
    <Story story={story} livery="arc" teaser={teaserText(data, 'purchases', TEASER)}>
      <At y={22} h={24} to={86} className="purchases-placard">
        <Placard>
          <Counter value={count} />
        </Placard>
      </At>
      {/* Two blocks: the first line ends with the board, the second runs to the gutter under the arc. */}
      <At y={49} to={86} className="purchases-claim">
        <FittedBlock lines={[first]} size="title" />
      </At>
      <At y={54} className="purchases-claim purchases-claim-main">
        <FittedBlock lines={[second]} size="figure" />
      </At>
      <At y={63} className="purchases-tag">
        <Tag>{tag(data)}</Tag>
      </At>
      {/* Body size: the first line then fits one line, as the storyboard's y 70 and y 74.5–80 need. */}
      <At y={70} className="purchases-lines">
        {lines(data).map((line) => (
          <Line key={line} size="body" className="purchases-line">
            {line}
          </Line>
        ))}
      </At>
    </Story>
  )
}
