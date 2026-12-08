/**
 * Story kit: the parts every story is built from. Import from `'../kit'`.
 *
 * ```tsx
 * export function Movements({ data }: StoryProps) {
 *   const landed = 3 + rollDuration(String(data.totals.movements).length)
 *   const story = useStoryTimeline({ settle: landed + 2 }, (tl, at) => {
 *     at.drop('.movements-placard', at.reveal)
 *     at.roll('[data-counter]', 3)
 *     at.fadeUp('.movements-line', landed + 1)
 *   })
 *   return (
 *     <Story story={story} livery="arc" teaser={teaserText(data, 'movements', '…')}>
 *       <At y={26} h={26} className="movements-placard">
 *         <Placard><Counter value={data.totals.movements} /></Placard>
 *       </At>
 *     </Story>
 *   )
 * }
 * ```
 */
import './kit.css'

export { dateRange, teaserText } from './copy'
export { FittedBlock, type FittedBlockProps, type FittedLineSpec, type StorySize } from './FittedBlock'
export { Livery, type LiveryProps } from './Livery'
export type { LiveryPattern } from './livery-paths'
export { motion, type MotionTokens } from './motion'
export { At, Counter, Line, Placard, Sticker, Story, Tag, Teaser, type AtProps, type PlacardProps, type StickerProps, type StoryRootProps, type Tone } from './parts'
export { kickLivery, rollDuration, useStoryTimeline, type Beats, type CountOptions, type RollOptions, type StoryTimelineOptions } from './timeline'
