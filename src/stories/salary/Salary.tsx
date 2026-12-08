import type { CSSProperties } from 'react'
import type { SalaryInsight, WrappedData } from '../../insights/types'
import { At, Counter, FittedBlock, Line, Placard, Sticker, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { AMOUNT_INSIDE, comparison, countFormat, END, ROLL_AT, ROW_COUNT, rows, SPEND_HEADING, SPEND_LABELS, tag, TEASER, timing, words, type SpendBar } from './copy'
import './salary.css'

/** Rows stand 5cqb apart from y 38. */
const ROWS_Y = 38
const ROW_STEP = 5
/** The comparison: its heading, then a label over each bar, `Un día normal` first as the measure. */
const SPEND = { heading: 60.5, rest: 64, payday: 71, bar: 2.2, h: 3.5, sentence: 78.5 } as const
/** With nothing to compare there are no bars and the sentence follows the rows. */
const SENTENCE_ALONE = 62

export function Salary({ data }: StoryProps) {
  return data.salary ? <SalaryStory data={data} salary={data.salary} /> : null
}

function SalaryStory({ data, salary }: { data: WrappedData; salary: SalaryInsight }) {
  const list = rows(salary)
  const payday = comparison(salary)
  const times = timing(salary)

  const story = useStoryTimeline({ settle: times.settle, dependencies: [list.length, payday?.mode, payday?.bars?.payday.length, payday?.bars?.rest.length] }, (tl, at) => {
    const { ease } = at.motion
    // The placard drops with blank cells; the question lands before the answer rolls.
    at.drop('.salary-placard', at.reveal)
    at.land('.salary-words [data-fit-line]', at.reveal + 0.3)
    at.show('.salary-placard [data-cell-strip]', ROLL_AT)
    at.roll('.salary-placard [data-counter]', ROLL_AT)
    at.fadeUp('.salary-tag', times.landed + 0.6)

    const stickers = at.select('.salary-row .kit-sticker')
    at.select('.salary-row').forEach((row, index) => {
      const time = times.rowAt(index)
      const { money } = list[index]
      if (index === 0) at.fadeUp(row, time)
      else at.drop(row, time)
      at.pop(stickers[index], time)
      if (index === 0 && money) {
        at.count(stickers[index], time, { to: money.amount, format: countFormat(money), duration: ROW_COUNT, impact: false })
        at.punch(stickers[index] ?? [], time + ROW_COUNT)
      }
    })

    at.fadeUp('.salary-sentence', times.sentenceAt)
    const [rest, pay] = at.select('.salary-bar') as HTMLElement[]
    if (!payday?.bars || !rest || !pay) return
    const { bars } = payday
    const grow = (bar: HTMLElement, share: number) => {
      bar.style.clipPath = `inset(0 ${(1 - share) * 100}% 0 0 round var(--story-radius-board))`
    }
    const state = { rest: 0, pay: 0 }
    const render = () => {
      grow(rest, state.rest)
      grow(pay, state.pay)
    }
    tl.call(render, [], 0)
    // The heading and both labels say what is about to be compared; then the normal day sets the measure.
    at.fadeUp('.salary-heading, .salary-bar-label', times.barsAt, { stagger: 0 })
    at.show([rest, pay], times.barsAt)
    const [restAmount, payAmount] = at.select('.salary-amount')
    const restSeconds = 0.5 * Math.min(1, bars.rest.length / bars.payday.length)
    tl.to(state, { rest: 1, duration: restSeconds, ease: 'none', onUpdate: render }, times.barsAt + 0.3)
    at.fadeUp(restAmount ?? [], times.barsAt + 0.3 + restSeconds)
    // The payday bar runs at the same speed until the two are level, or until it stops short.
    const levelShare = Math.min(1, bars.rest.length / bars.payday.length)
    const levelSeconds = 0.5 * Math.min(1, bars.payday.length / bars.rest.length)
    tl.to(state, { pay: levelShare, duration: levelSeconds, ease: 'none', onUpdate: render }, times.level - levelSeconds)
    if (payday.mode === 'more' && levelShare < 1) {
      const past = (share: number) => levelShare + (1 - levelShare) * share
      tl.to(state, { pay: past(0.94), duration: 1.3, ease: ease.count, onUpdate: render }, times.level)
      tl.to(state, { pay: past(0.975), duration: 0.45, ease: 'none', onUpdate: render }, times.level + 1.3)
      tl.to(state, { pay: 1, duration: 0.05, ease: 'none', onUpdate: render }, times.barLanded - 0.05)
      at.impact(pay, times.barLanded)
    }
    at.fadeUp(payAmount ?? [], times.barLanded + 0.1)
  })

  const bar = (which: 'rest' | 'payday', spend: SpendBar) => {
    const amount = <span className="salary-amount">{spend.amount}</span>
    const inside = spend.length >= AMOUNT_INSIDE
    return (
      <>
        <At y={SPEND[which]} to={END} className="salary-bar-label">
          <Line size="note">{SPEND_LABELS[which]}</Line>
        </At>
        <At y={SPEND[which] + SPEND.bar} h={SPEND.h} to={END} className="salary-track">
          <div className="salary-bar" data-tone={which === 'rest' ? 'cream' : 'cobalt'} style={{ '--length': spend.length } as CSSProperties}>
            {inside && amount}
          </div>
          {!inside && amount}
        </At>
      </>
    )
  }

  return (
    <Story story={story} livery="rail" teaser={teaserText(data, 'salary', TEASER)} className="salary">
      <At y={14} h={16} to={38} className="salary-placard">
        <Placard>
          <Counter value={salary.paydays} size="figure" />
        </Placard>
      </At>
      <At y={14} h={16} x={42} to={END} className="salary-words">
        <FittedBlock lines={words(salary)} />
      </At>
      <At y={32} to={END} className="salary-tag">
        <Tag>{tag(salary)}</Tag>
      </At>
      {list.map((row, index) => (
        <At key={row.id} y={ROWS_Y + index * ROW_STEP} h={4.5} to={END} className="salary-row">
          <Sticker>{row.sticker}</Sticker>
          <p className="salary-phrase">{row.phrase}</p>
        </At>
      ))}
      {payday?.bars && (
        <>
          <At y={SPEND.heading} to={END} className="salary-heading">
            <Line size="body">{SPEND_HEADING}</Line>
          </At>
          {bar('rest', payday.bars.rest)}
          {bar('payday', payday.bars.payday)}
        </>
      )}
      {payday && (
        <At y={payday.bars ? SPEND.sentence : SENTENCE_ALONE} to={END} className="salary-sentence">
          <Line size="body">{payday.sentence}</Line>
        </At>
      )}
    </Story>
  )
}
