import { At, Counter, FittedBlock, Line, Placard, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { lines, tag, TEASER, WORD } from './copy'

export function Movements({ data }: StoryProps) {
  const story = useStoryTimeline({ settle: 5.4 }, (_, at) => {
    at.drop('.movements-placard', at.reveal)
    at.roll('[data-counter]', 2.9)
    at.land('.movements-word [data-fit-line]', 4.4)
    at.fadeUp('.movements-tag', 4.5)
    at.fadeUp('.movements-line', 4.8, { stagger: 0.3 })
  })
  const [days, purchases] = lines(data)

  return (
    <Story story={story} livery="arc" teaser={teaserText(data, 'movements', TEASER)}>
      <At y={26} h={26} className="movements-placard">
        <Placard>
          <Counter value={data.totals.movements} />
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
