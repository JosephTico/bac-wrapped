import { At, FittedBlock, Line, Story, Tag, TouchLabel, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { blockLines, line, tag } from './copy'
import './cover.css'

export function Cover({ data }: StoryProps) {
  const story = useStoryTimeline({ teaser: false, settle: 2.2 }, (_, at) => {
    at.land('.cover-block [data-fit-line]', 0.4)
    // The year is the last line down: the livery answers it.
    at.kick(1.2)
    at.fadeUp('.cover-line', 1.5)
    at.fadeUp('.cover-tag', 1.8)
    at.fadeUp('.cover-hint', 3)
  })
  const [first, second, year] = blockLines(data)

  return (
    <Story story={story} livery="sweep">
      <At y={20} className="cover-block">
        <FittedBlock lines={[first, second, { text: year, size: 'mega' }]} />
      </At>
      {/* One stack: a longer line from the AI pushes the tag down instead of landing on it. */}
      <At y={62} className="cover-facts">
        <Line className="cover-line">{line(data)}</Line>
        <Tag className="cover-tag">{tag(data)}</Tag>
      </At>
      {/* Under the sweep, where the ground is wide enough for the longer of its two wordings. */}
      <At y={91} className="cover-hint">
        {/* A line of the story, so it moves clear of the livery as any other text does. */}
        <Line size="note">
          <TouchLabel story="cover" gesture="start" place="flow" />
        </Line>
      </At>
    </Story>
  )
}
