import { cover } from './cover'
import { STORY_IDS } from './ids'
import type { StoryDefinition } from './types'

const ORDER = new Map<string, number>(STORY_IDS.map((id, index) => [id, index]))

/** Every story definition, sorted into `STORY_IDS` order. Add new stories to the array. */
export const STORIES: readonly StoryDefinition[] = [cover].sort((a, b) => ORDER.get(a.id)! - ORDER.get(b.id)!)
