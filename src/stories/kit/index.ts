/**
 * Story kit: the parts every story is built from. Import from `'../kit'`.
 *
 * ```tsx
 * export function Purchases({ data }: StoryProps) {
 *   const landed = 3.4 + rollDuration(String(data.totals.purchases).length)
 *   const story = useStoryTimeline({ settle: landed + 2.2 }, (tl, at) => {
 *     at.drop('.purchases-placard', at.reveal)
 *     at.roll('[data-counter]', 3.4)
 *     at.fadeUp('.purchases-line', landed + 1.1)
 *   })
 *   return (
 *     <Story story={story} livery="arc" teaser={TEASER}>
 *       <At y={22} h={24} to={86} className="purchases-placard">
 *         <Placard><Counter value={data.totals.purchases} /></Placard>
 *       </At>
 *     </Story>
 *   )
 * }
 * ```
 */
import './kit.css'

export { dateRange, EXPAND, TOUCH, type TouchGesture } from './copy'
export { ExpandFace, ExpandMark, ExpandNode, ExpandStory, type ExpandNodeProps, type ExpandStoryProps } from './Expand'
export { EXPAND_WINDOW, expandCount } from './expand-rules'
export { FittedBlock, type FittedBlockProps, type FittedLineSpec, type StorySize } from './FittedBlock'
export { Flip, type FlipProps } from './Flip'
export { Livery, type LiveryProps } from './Livery'
export type { LiveryPattern } from './livery-paths'
export { Marquee, type MarqueeProps } from './Marquee'
export { MARQUEE } from './marquee-rules'
export { NAME_FLOOR } from './fit'
export { motion, type MotionTokens } from './motion'
export { At, Counter, Line, Placard, Sticker, Story, Tag, Teaser, type AtProps, type PlacardProps, type StickerProps, type StoryRootProps, type Tone } from './parts'
export { kickLivery, rollDuration, useStoryTimeline, type Beats, type CountOptions, type RollOptions, type StoryTimelineOptions } from './timeline'
export { NameBlock, type NameBlockProps } from './NameBlock'
export { posterAmount, posterHoles, posterLineShift, posterName, posterTracked } from './poster-parts'
export { RankList, type RankListProps, type RankRow } from './RankList'
export { TouchLabel, type TouchLabelProps } from './touch'
export { useVisitState } from './visit'
export { useExpandNode, type ExpandNodeState } from './useExpandNode'
