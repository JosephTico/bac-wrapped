import type { CSSProperties } from 'react'
import { formatColones } from '../../format'
import { At, FittedBlock, Line, Sticker, Story, Teaser, teaserText, useStoryTimeline } from '../kit'
import { NameBlock } from '../top-merchant/NameBlock'
import { useVisitState } from '../top-merchant/visit'
import type { StoryProps } from '../types'
import { buttonLabel, factList, HEADING, HINT, rowBox, rows, STACK_TOP, TEASER, TONES } from './copy'
import './top-merchants.css'

/** The heading is in at 2.6; rows land from here, one every `GAP` seconds. */
const FIRST = 2.9
const GAP = 0.45

export function TopMerchants({ data }: StoryProps) {
  const list = rows(data)
  const count = list.length
  /** Rows land from the last place to the first. */
  const landing = (index: number) => FIRST + (count - 1 - index) * GAP
  const complete = landing(0)
  const [open, setOpen] = useVisitState<number | null>(null)
  const story = useStoryTimeline({ settle: complete + 0.8, waiting: open !== null }, (tl, at) => {
    at.show('.tms-heading', at.reveal)
    at.stretch('.tms-heading [data-fit-line]', at.reveal)
    at.select('.tms-row').forEach((board, index) => {
      at.drop(board, landing(index))
      // A row gives way to the one landing above it until the stack is complete.
      if (index > 0) {
        tl.fromTo(board, { '--dim': 0 }, { '--dim': 1, duration: 0.2, ease: 'none' }, landing(index - 1))
        tl.to(board, { '--dim': 0, duration: 0.3, ease: 'none' }, complete + 0.5)
      }
    })
    // The first place lands with the impact, and its name stretches last.
    at.stretch('.tms-row:first-child [data-fit-line]', complete + 0.1)
    at.impact('.tms-row:first-child', complete + 0.3)
    at.show('.tms-controls', complete + 0.5)
    at.fadeUp('.tms-hint', complete + 1.2)
  })
  const stack = rowBox(count - 1)
  const box = (index: number) => {
    const { top, height } = rowBox(index)
    return { '--row-y': top, '--row-h': height, '--row-z': count - index } as CSSProperties
  }

  return (
    <Story story={story} livery="speed">
      <div className="tms-visual" aria-hidden="true">
        <Teaser>{teaserText(data, 'top-merchants', TEASER)}</Teaser>
        <At y={13} className="tms-heading">
          <FittedBlock lines={[HEADING]} />
        </At>
        <At y={STACK_TOP} h={stack.top + stack.height}>
          {list.map((merchant, index) => (
            <div key={merchant.key} className="tms-row" data-open={open === index || undefined} style={box(index)}>
              <div className="tms-flip" data-tone={TONES[index]}>
                <div className="tms-face tms-front">
                  <Sticker tone="ink" size={index === 0 ? 'lead' : 'body'}>
                    {index + 1}
                  </Sticker>
                  <div className="tms-name">
                    <NameBlock text={merchant.name.toLocaleUpperCase('es')} sizes={index === 0 ? ['headline', 'title', 'lead'] : ['title', 'lead', 'body']} />
                  </div>
                  <span className="tms-amount">{formatColones(merchant.total.totalCrc)}</span>
                </div>
                <div className="tms-face tms-back">
                  {factList(merchant).map((fact) => (
                    <span key={fact}>{fact}</span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </At>
        <At y={83} className="tms-hint">
          <Line size="body">{HINT}</Line>
        </At>
      </div>

      <At y={STACK_TOP} h={stack.top + stack.height} className="tms-controls">
        {list.map((merchant, index) => (
          <button
            key={merchant.key}
            type="button"
            className="tms-button"
            style={box(index)}
            aria-label={buttonLabel(merchant, index + 1)}
            aria-pressed={open === index}
            onClick={() => setOpen(open === index ? null : index)}
          />
        ))}
      </At>
      <p className="visually-hidden" aria-live="polite">
        {open !== null && list[open] && `${factList(list[open]).join('. ')}.`}
      </p>
    </Story>
  )
}
