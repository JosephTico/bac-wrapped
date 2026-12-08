import { STORY_IDS, type StoryId } from './ids'
import type { StoryDefinition } from './types'

/**
 * Stories register themselves: every `src/stories/<folder>/index.ts` that
 * default-exports a `StoryDefinition` is picked up. No shared file changes
 * when a story is added.
 */
const modules = import.meta.glob<{ default: StoryDefinition }>(['./*/index.ts', '!./kit/index.ts'], { eager: true })

const byId = new Map<StoryId, StoryDefinition>(Object.values(modules).map((module) => [module.default.id, module.default]))

/** Every story found, in `STORY_IDS` order. An id without a folder is simply absent. */
export const STORIES: readonly StoryDefinition[] = STORY_IDS.flatMap((id) => byId.get(id) ?? [])
