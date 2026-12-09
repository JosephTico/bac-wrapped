import type { CSSProperties } from 'react'
import { formatCount } from '../../format'
import { At, FittedBlock, Line, Placard, Sticker, Story, useStoryTimeline } from '../kit'
import { NameBlock } from '../kit'
import type { StoryProps } from '../types'
import { lines, MORE_PAD, NAME_TO, punches, regular, SPOTS, teaser, word } from './copy'
import './regular.css'

/** The holes punch between these two times, whatever the count. */
const PUNCH_FROM = 3.7
const PUNCH_FOR = 1.8
const PUNCHED = PUNCH_FROM + PUNCH_FOR

export function Regular({ data }: StoryProps) {
  const merchant = regular(data)
  const count = merchant?.count ?? 0
  const story = useStoryTimeline({ settle: 7 }, (tl, at) => {
    at.show('.regular-name', at.reveal)
    at.stretch('.regular-name [data-fit-line]', at.reveal)
    at.kick(at.reveal)
    at.drop('.regular-card', 3.1)
    // The card fills in reading order while the figure counts in step with it.
    tl.fromTo('.regular-hole', { scale: 0 }, { scale: 1, duration: 0.08, ease: 'none', stagger: { amount: PUNCH_FOR - 0.08 } }, PUNCH_FROM)
    at.show('.regular-figure', PUNCH_FROM)
    at.count('.regular-figure-live', PUNCH_FROM, { to: count, duration: PUNCH_FOR, ease: 'none', buildUp: false, format: formatCount })
    at.pop('.regular-more', PUNCHED)
    // The last punch lands with the count's hit, and the word arrives.
    at.show('.regular-word', PUNCHED + 0.2)
    at.stretch('.regular-word [data-fit-line]', PUNCHED + 0.2)
    at.fadeUp('.regular-line', PUNCHED + 0.6, { stagger: 0.3 })
  })
  if (!merchant) return null
  const { punched, more } = punches(count)

  return (
    <Story story={story} livery="arc" teaser={teaser(data)}>
      <At y={18} h={16} to={NAME_TO} className="regular-name">
        <NameBlock text={merchant.name.toLocaleUpperCase('es')} sizes={['figure', 'headline', 'title', 'lead']} />
      </At>
      <At y={38} h={24} to={NAME_TO} className="regular-card">
        <Placard tone="cream" className="regular-grid">
          {Array.from({ length: SPOTS }, (_, index) =>
            more && index === SPOTS - 1 ? (
              <span key={index} className="regular-more" style={{ '--regular-more-pad': `${MORE_PAD}em` } as CSSProperties}>
                <Sticker tone="ink" size="note">
                  {more}
                </Sticker>
              </span>
            ) : (
              <span key={index} className="regular-spot">
                {index < punched && <span className="regular-hole" />}
              </span>
            ),
          )}
        </Placard>
      </At>
      <At y={65} h={8} className="regular-count">
        <span className="regular-figure">
          {/* The final figure holds the width, so the word beside it never refits while it counts. */}
          <span className="regular-figure-size">{formatCount(count)}</span>
          <span className="regular-figure-live">{formatCount(count)}</span>
        </span>
        <div className="regular-word">
          <FittedBlock lines={[word(merchant)]} />
        </div>
      </At>
      {/* One stack, so a line that wraps pushes the next one down instead of landing on it. */}
      <At y={77} className="regular-lines">
        {lines(data, merchant).map((line) => (
          <Line key={line} size="body" className="regular-line">
            {line}
          </Line>
        ))}
      </At>
    </Story>
  )
}
