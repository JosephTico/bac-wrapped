/** The sample year's stories for the preview. Loaded with the preview, never with the page. */

import { sampleWrapped } from '../../sample/wrapped'
import type { StoryId } from '../../stories/ids'
import { STORIES } from '../../stories/registry'
import type { StoryDefinition } from '../../stories/types'

/** The stories with these ids that play for the sample year, in the order asked. */
export function sampleStories(ids: readonly StoryId[]): StoryDefinition[] {
  return ids.flatMap((id) => {
    const story = STORIES.find((candidate) => candidate.id === id)
    return story && story.available(sampleWrapped) && !story.skip?.(sampleWrapped) ? [story] : []
  })
}
