import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { formatColones, formatPercent } from '../../format'
import { At, FittedBlock, Line, Placard, Sticker, Story, Teaser, TouchLabel, useStoryTimeline } from '../kit'
import { NameBlock } from '../kit'
import { useVisitState } from '../kit'
import type { StoryProps } from '../types'
import { boards, closing, COLUMN, HEADING, heights, more, TEASER } from './copy'
import './categories.css'

/** The heading is in at 2.6; the column grows from here, one board every `GAP` seconds. */
const FIRST = 2.9
const GAP = 0.35

/** The sizes an open board's lines may take, largest first. */
const MORE_SIZES = ['title', 'lead', 'body', 'note'] as const

/**
 * What an open board adds under its row, at the largest size at which all of
 * it fits the room the board leaves: the room is a share of the frame's
 * height and the type a share of its width, so a long merchant name or a
 * short screen would otherwise push the last line under the board's edge.
 */
function More({ lines }: { lines: readonly string[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    // One pixel of slack: the lines land on fractions of a pixel.
    const check = () => {
      if (step < MORE_SIZES.length - 1 && element.scrollHeight > element.clientHeight + 1) setStep(step + 1)
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(element)
    return () => observer.disconnect()
  }, [step])
  return (
    <div ref={box} className="cat-more" data-size={MORE_SIZES[step]}>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}

export function Categories({ data }: StoryProps) {
  const list = boards(data)
  const built = FIRST + GAP * list.length
  // Undefined until the first tap: the column only eases between sizes once it has been touched.
  const [open, setOpen] = useVisitState<number | null | undefined>(undefined)
  const story = useStoryTimeline({ settle: built + 0.8, waiting: typeof open === 'number' }, (tl, at) => {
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
  const expanded = typeof open === 'number'
  const now = heights(list, expanded ? open : null)
  const rest = closing(data)
  const column = { y: COLUMN.top, to: COLUMN.to, h: COLUMN.height }

  return (
    <Story story={story} livery="rail">
      <div className="cat-visual" aria-hidden="true">
        <Teaser>{TEASER}</Teaser>
        <At y={13} to={COLUMN.to} className="cat-heading">
          <FittedBlock lines={[HEADING]} />
        </At>
        <At {...column} className="cat-column">
          {list.map((board, index) => {
            const isOpen = open === index
            const big = now[index] >= COLUMN.big
            return (
              <div
                key={board.key}
                className="cat-board"
                data-open={isOpen || undefined}
                data-eased={open !== undefined || undefined}
                data-big={big || undefined}
                style={{ '--h': now[index] } as CSSProperties}
              >
                <Placard tone={board.tone} className="cat-face">
                  <div className="cat-row">
                    <div className="cat-label">
                      <NameBlock text={board.label} sizes={big ? ['headline', 'title', 'lead'] : ['title', 'lead', 'body']} />
                    </div>
                    <span className="cat-amount">{formatColones(board.totalCrc)}</span>
                    <Sticker tone={board.sticker} size="note">
                      {formatPercent(board.share)}
                    </Sticker>
                  </div>
                  {isOpen && <More lines={more(board)} />}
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
        {list.map((board, index) => (
          <button
            key={board.key}
            type="button"
            className="cat-button"
            data-eased={open !== undefined || undefined}
            style={{ '--h': now[index] } as CSSProperties}
            aria-label={`${board.name}, ${formatPercent(board.share)}, ${formatColones(board.totalCrc)}`}
            aria-expanded={open === index}
            onClick={() => setOpen(open === index ? null : index)}
          >
            {/* The ground under the stack belongs to the closing line: the touch label sits over the first board, at its end, under the heading. */}
            {index === 0 && <TouchLabel story="categories" gesture="open" place="above-end" />}
          </button>
        ))}
      </At>
      <p className="visually-hidden" aria-live="polite">
        {expanded && list[open] && `${more(list[open]).join('. ')}.`}
      </p>
    </Story>
  )
}
