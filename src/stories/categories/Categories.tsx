import type { CSSProperties } from 'react'
import { formatColones, formatPercent } from '../../format'
import { At, FittedBlock, Placard, Sticker, Story, Teaser, teaserText, useStoryTimeline } from '../kit'
import { NameBlock } from '../top-merchant/NameBlock'
import { useVisitState } from '../top-merchant/visit'
import type { StoryProps } from '../types'
import { boards, COLUMN, detail, DETAIL_FROM, HEADLINE_FROM, heights, more, TEASER } from './copy'
import './categories.css'

/** Seconds between one board opening and the next. */
const GAP = 0.35

export function Categories({ data }: StoryProps) {
  const list = boards(data)
  const settle = 2.6 + GAP * list.length + 0.8
  // Undefined until the first tap: the column only eases between sizes once it has been touched.
  const [open, setOpen] = useVisitState<number | null | undefined>(undefined)
  const story = useStoryTimeline({ settle, waiting: typeof open === 'number' }, (tl, at) => {
    const { ease, duration } = at.motion
    at.select('.cat-board').forEach((board, index) => {
      const time = at.reveal + index * GAP
      // The column grows from the top: each board opens and pushes the next one down.
      tl.fromTo(board, { '--grow': 0 }, { '--grow': 1, duration: duration.beat, ease: ease.smoothOut }, time)
      at.stretch(board.querySelectorAll('.cat-label [data-fit-line]'), time)
      at.pop(board.querySelector('.kit-sticker'), time + 0.2)
      const line = board.querySelector('.cat-detail')
      if (line) at.fadeUp(line, time + 0.3)
      if (index === 0) at.kick(time + 0.1)
    })
    at.show('.cat-controls', at.reveal + GAP * list.length)
    at.kick(at.reveal + GAP * list.length + 0.3)
  })
  const rest = heights(list, null)
  const now = heights(list, typeof open === 'number' ? open : null)
  const expanded = typeof open === 'number'

  return (
    <Story story={story} livery="rail">
      <div className="cat-visual" aria-hidden="true">
        <Teaser>{teaserText(data, 'categories', TEASER)}</Teaser>
        <At y={COLUMN.top} to={84} h={COLUMN.height} className="cat-column">
          {list.map((board, index) => {
            const isOpen = open === index
            // A board squeezed by an open one, or short at rest, letters its label a step smaller.
            const small = expanded ? !isOpen : rest[index] < HEADLINE_FROM
            const [amount, where] = detail(board)
            return (
              <div
                key={board.key}
                className="cat-board"
                data-open={isOpen || undefined}
                data-eased={open !== undefined || undefined}
                data-small={small || undefined}
                style={{ '--h': now[index] } as CSSProperties}
              >
                <Placard tone={board.tone} className="cat-face">
                  <div className="cat-head">
                    <div className="cat-label">
                      <NameBlock text={board.label} sizes={small ? ['title', 'lead', 'body'] : ['headline', 'title', 'lead']} />
                    </div>
                    <Sticker tone={board.sticker} size={small ? 'note' : 'body'}>
                      {formatPercent(board.share)}
                    </Sticker>
                  </div>
                  {rest[index] >= DETAIL_FROM && (
                    <p className="cat-detail">
                      {amount}
                      {where}
                    </p>
                  )}
                  <div className="cat-more">
                    <FittedBlock lines={[amount]} />
                    {more(board).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                </Placard>
              </div>
            )
          })}
        </At>
      </div>

      <At y={COLUMN.top} to={84} h={COLUMN.height} className="cat-controls">
        {list.map((board, index) => (
          <button
            key={board.key}
            type="button"
            className="cat-button"
            data-eased={open !== undefined || undefined}
            style={{ '--h': now[index] } as CSSProperties}
            aria-label={`${board.name}, ${formatPercent(board.share)}`}
            aria-expanded={open === index}
            onClick={() => setOpen(open === index ? null : index)}
          />
        ))}
      </At>
      <p className="visually-hidden" aria-live="polite">
        {expanded && list[open] && `${formatColones(list[open].totalCrc)}. ${more(list[open]).join('. ')}.`}
      </p>
    </Story>
  )
}
