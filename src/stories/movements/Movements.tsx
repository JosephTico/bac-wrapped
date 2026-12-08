import { At, Counter, FittedBlock, Line, Placard, rollDuration, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { lines, tag, TEASER, WORD } from './copy'

/** The cells start spinning once the placard has dropped and come to rest. */
const ROLL_AT = 3.1

export function Movements({ data }: StoryProps) {
  const count = data.totals.movements
  // The figure lands when the last cell locks; everything after waits for it.
  const landed = ROLL_AT + rollDuration(String(count).length)
  const story = useStoryTimeline({ settle: landed + 2.1 }, (_, at) => {
    at.drop('.movements-placard', at.reveal)
    at.roll('[data-counter]', ROLL_AT)
    at.land('.movements-word [data-fit-line]', landed + 0.6)
    at.fadeUp('.movements-tag', landed + 0.8)
    at.fadeUp('.movements-line', landed + 1.2, { stagger: 0.3 })
  })
  const [days, purchases] = lines(data)

  return (
    <Story story={story} livery="arc" teaser={teaserText(data, 'movements', TEASER)}>
      <At y={26} h={26} className="movements-placard">
        <Placard>
          <Counter value={count} />
        </Placard>
      </At>
      <At y={54} className="movements-word">
        <FittedBlock lines={[WORD]} />
      </At>
      <At y={62} className="movements-tag">
        <Tag>{tag(data)}</Tag>
      </At>
      <At y={68} className="movements-line">
        <Line>{days}</Line>
      </At>
      <At y={73} className="movements-line">
        <Line>{purchases}</Line>
      </At>
    </Story>
  )
}
