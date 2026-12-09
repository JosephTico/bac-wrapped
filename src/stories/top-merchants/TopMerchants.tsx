import type { CSSProperties } from 'react'
import { formatColones } from '../../format'
import { At, ExpandStory, FittedBlock, Flip, RankList, Sticker, Story, Teaser, TouchLabel, useStoryTimeline } from '../kit'
import { NameBlock } from '../kit'
import { useVisitState } from '../kit'
import type { StoryProps } from '../types'
import { buttonLabel, factList, HEADING, opener, OPENER_Y, ranking, rankingLabel, rowBox, rows, STACK_TOP, TEASER, TONES } from './copy'
import './top-merchants.css'

/** The heading is in at 2.6; rows land from here, one every `GAP` seconds. */
const FIRST = 2.9
const GAP = 0.45

export function TopMerchants({ data }: StoryProps) {
  const list = rows(data)
  const count = list.length
  const all = ranking(data)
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
    // The rows take taps once the stack is complete; the label points at the first one.
    at.arm('.tms-row', complete + 0.5)
    // The five are the head of the whole ranking: its opener comes in under them.
    at.fadeUp('.kit-expand-opener', complete + 0.9)
    at.touch(complete + 1.2)
  })
  const stack = rowBox(count - 1)
  const box = (index: number) => {
    const { top, height } = rowBox(index)
    return { '--row-y': top, '--row-h': height, '--row-z': count - index } as CSSProperties
  }

  return (
    <Story story={story} livery="speed">
      <div className="tms-visual" aria-hidden="true">
        <Teaser>{TEASER}</Teaser>
        <At y={13} className="tms-heading">
          <FittedBlock lines={[HEADING]} />
        </At>
      </div>
      <ExpandStory label={opener(data)} title={HEADING} openerY={OPENER_Y} sheet={<RankList numbered label={rankingLabel(all.length)} rows={all} />}>
        <At y={STACK_TOP} h={stack.top + stack.height}>
          {list.map((merchant, index) => (
            <Flip
              key={merchant.key}
              className="tms-row"
              axis="x"
              tone={TONES[index]}
              style={box(index)}
              label={buttonLabel(merchant, index + 1)}
              turned={open === index}
              // One row shows its back at a time: another row's tap turns this one back, its own tap too.
              onTurn={() => setOpen(open === index ? null : index)}
              front={
                <>
                  <Sticker tone="ink" size={index === 0 ? 'lead' : 'body'}>
                    {index + 1}
                  </Sticker>
                  <span className="tms-name">
                    <NameBlock text={merchant.name.toLocaleUpperCase('es')} sizes={index === 0 ? ['headline', 'title', 'lead'] : ['title', 'lead', 'body']} />
                  </span>
                  <span className="tms-amount">{formatColones(merchant.total.totalCrc)}</span>
                </>
              }
              back={factList(merchant).map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
            >
              {/* One touch label for the stack: it hangs under the last row, a step down so it clears the livery that passes there. */}
              {index === count - 1 && <TouchLabel story="top-merchants" gesture="turnOne" />}
            </Flip>
          ))}
        </At>
      </ExpandStory>
      <p className="visually-hidden" aria-live="polite">
        {open !== null && list[open] && `${factList(list[open]).join('. ')}.`}
      </p>
    </Story>
  )
}
