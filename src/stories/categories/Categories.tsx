import type { CSSProperties } from 'react'
import { formatColones, formatPercent } from '../../format'
import { At, ExpandFace, ExpandMark, ExpandNode, FittedBlock, Line, Placard, RankList, Sticker, Story, Teaser, TouchLabel, useExpandNode, useStoryTimeline } from '../kit'
import { NameBlock } from '../kit'
import type { StoryProps } from '../types'
import { boards, closing, COLUMN, facts, HEADING, heights, merchantRows, merchantsLabel, more, TEASER } from './copy'
import './categories.css'

/** The heading is in at 2.6; the column grows from here, one board every `GAP` seconds. */
const FIRST = 2.9
const GAP = 0.35

export function Categories({ data }: StoryProps) {
  const list = boards(data)
  const built = FIRST + GAP * list.length
  // A board is a node that expands: it opens into its merchants over the column, and the other boards give way.
  const node = useExpandNode<number>()
  const opened = node.open !== null
  const shown = node.shown === null ? undefined : list[node.shown]
  const story = useStoryTimeline({ settle: built + 0.8, waiting: opened }, (tl, at) => {
    const { ease, duration } = at.motion
    at.show('.cat-heading', at.reveal)
    at.stretch('.cat-heading [data-fit-line]', at.reveal)
    at.select('.cat-board').forEach((board, index) => {
      const time = FIRST + index * GAP
      // The column grows from the top: each board opens and pushes the next one down.
      tl.fromTo(board, { '--grow': 0 }, { '--grow': 1, duration: duration.beat, ease: ease.smoothOut }, time)
      at.stretch(board.querySelectorAll('.cat-label [data-fit-line]'), time)
      at.pop(board.querySelector('.kit-sticker'), time + 0.2)
      if (index === 0) at.kick(time + 0.1)
    })
    at.show('.cat-controls', built)
    at.kick(built + 0.3)
    at.fadeUp('.cat-closing', built + 0.3)
    at.touch(built + 0.6)
  })
  const now = heights(list)
  const rest = closing(data)
  const column = { y: COLUMN.top, to: COLUMN.to, h: COLUMN.height }

  return (
    <Story story={story} livery="rail">
      <div className="cat-visual" aria-hidden="true">
        <Teaser>{TEASER}</Teaser>
        <At y={13} to={COLUMN.to} className="cat-heading">
          <FittedBlock lines={[HEADING]} />
        </At>
        <At {...column} className={opened ? 'cat-column cat-away' : 'cat-column'}>
          {list.map((board, index) => {
            const big = now[index] >= COLUMN.big
            return (
              <div key={board.key} className="cat-board" data-big={big || undefined} style={{ '--h': now[index] } as CSSProperties}>
                <Placard tone={board.tone} className="cat-face">
                  <div className="cat-row">
                    <div className="cat-label">
                      <NameBlock text={board.label} sizes={big ? ['headline', 'title', 'lead', 'body'] : ['title', 'lead', 'body']} />
                    </div>
                    <span className="cat-amount">{formatColones(board.totalCrc)}</span>
                    <Sticker tone={board.sticker} size="note">
                      {formatPercent(board.share)}
                    </Sticker>
                    <ExpandMark />
                  </div>
                </Placard>
              </div>
            )
          })}
          {rest && (
            <Line size="body" className="cat-closing">
              {rest}
            </Line>
          )}
        </At>
      </div>

      <At {...column} className="cat-controls">
        {/* While a board is open the others are out of reach, under its panel. */}
        <div className="cat-buttons" inert={opened}>
          {list.map((board, index) => (
            <button
              key={board.key}
              type="button"
              className="cat-button"
              style={{ '--h': now[index] } as CSSProperties}
              aria-label={`${board.name}, ${formatPercent(board.share)}, ${formatColones(board.totalCrc)}`}
              aria-expanded={node.open === index}
              onClick={(event) => node.toggle(index, event.currentTarget)}
            >
              {/* The ground under the stack belongs to the closing line: the touch label sits over the first board, at its end, under the heading. */}
              {index === 0 && <TouchLabel story="categories" gesture="open" place="above-end" />}
            </button>
          ))}
        </div>
      </At>
      <At {...column} className="cat-expand">
        {shown && (
          <ExpandNode state={node} label={shown.name} tone={shown.tone} head={<ExpandFace name={shown.label} amount={formatColones(shown.totalCrc)} facts={facts(shown)} />}>
            <RankList numbered label={merchantsLabel(shown)} rows={merchantRows(shown)} />
          </ExpandNode>
        )}
      </At>
      <p className="visually-hidden" aria-live="polite">
        {node.open !== null && list[node.open] && `${more(list[node.open]).join('. ')}.`}
      </p>
    </Story>
  )
}
