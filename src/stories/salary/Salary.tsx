import type { SalaryInsight, WrappedData } from '../../insights/types'
import { At, Counter, FittedBlock, Line, Placard, rollDuration, Sticker, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { BAR_LABELS, bars, countFormat, END, REST_BAR, rows, tag, TEASER, WORDS } from './copy'
import './salary.css'

/** The cells start spinning once the question (`DÍAS DE PAGO`) is on screen. */
const ROLL_AT = 3.3
/** The first row's amount counts for this long. */
const ROW_COUNT = 1.2
/** Rows stand 5cqb apart from y 38. */
const ROWS_Y = 38
const ROW_STEP = 5

/** When each beat falls, from the number of digits and rows and whether the payday bar outruns the other. */
function schedule(digits: number, rowCount: number, payday: { outruns: boolean } | null) {
  const landed = ROLL_AT + rollDuration(digits)
  const firstRow = landed + 1.2
  // The other rows follow the first one's count, half a second apart.
  const rowAt = (index: number) => (index === 0 ? firstRow : firstRow + ROW_COUNT + 0.4 + (index - 1) * 0.5)
  const rowsDone = rowCount > 1 ? rowAt(rowCount - 1) : firstRow + ROW_COUNT
  const barsAt = rowsDone + 0.8
  const level = barsAt + 1.2
  // Past level: 1.3 s of run, 0.45 s of crawl and 0.45 s hanging just short.
  const barLanded = payday?.outruns ? level + 2.2 : level
  const settle = payday ? barLanded + 1.3 : rowsDone + 0.6
  return { landed, rowAt, barsAt, level, barLanded, settle }
}

export function Salary({ data }: StoryProps) {
  return data.salary ? <SalaryStory data={data} salary={data.salary} /> : null
}

function SalaryStory({ data, salary }: { data: WrappedData; salary: SalaryInsight }) {
  const list = rows(salary)
  const payday = bars(salary)
  const times = schedule(String(salary.paydays).length, list.length, payday)

  const story = useStoryTimeline({ settle: times.settle, dependencies: [list.length, payday?.length] }, (tl, at) => {
    const { ease } = at.motion
    // A figure landing without the livery: the punch alone.
    const punch = (target: Element, time: number) => {
      tl.fromTo(target, { scale: 1 }, { scale: 1.07, duration: 0.09, ease: 'power2.out' }, time)
      tl.to(target, { scale: 1, duration: 0.5, ease: ease.detent }, time + 0.09)
    }

    // The placard drops with blank cells; the question lands before the answer rolls.
    at.drop('.salary-placard', at.reveal)
    at.land('.salary-words [data-fit-line]', at.reveal + 0.3)
    at.show('.salary-placard [data-cell-strip]', ROLL_AT)
    at.roll('.salary-placard [data-counter]', ROLL_AT)
    at.fadeUp('.salary-tag', times.landed + 0.6)

    const stickers = at.select('.salary-row .kit-sticker')
    at.select('.salary-row').forEach((row, index) => {
      const time = times.rowAt(index)
      const { id, money } = list[index]
      if (index === 0) at.fadeUp(row, time)
      else at.drop(row, time)
      at.pop(stickers[index], time, id === 'raise' ? { ease: ease.bounce } : undefined)
      if (index === 0 && money) {
        at.count(stickers[index], time, { to: money.amount, format: countFormat(money), duration: ROW_COUNT, impact: false })
        punch(stickers[index], time + ROW_COUNT)
      }
      // The raise steps up, as it did.
      if (id === 'raise') tl.to(row, { y: -at.cqb(0.6), duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1 }, time + 0.5)
    })

    const [rest, pay] = at.select('.salary-bar') as HTMLElement[]
    if (!payday || !rest || !pay) return
    const grow = (bar: HTMLElement, share: number) => {
      bar.style.clipPath = `inset(0 ${(1 - share) * 100}% 0 0 round var(--story-radius-board))`
    }
    const state = { rest: 0, pay: 0 }
    const render = () => {
      grow(rest, state.rest)
      grow(pay, state.pay)
    }
    tl.call(render, [], 0)
    at.show([rest, pay], times.barsAt)
    tl.to(state, { rest: 1, duration: 0.5, ease: 'none', onUpdate: render }, times.barsAt)
    // The payday bar runs at the same speed until the two are level.
    const levelShare = Math.min(1, REST_BAR / payday.length)
    const levelSeconds = 0.5 * Math.min(1, payday.length / REST_BAR)
    tl.to(state, { pay: levelShare, duration: levelSeconds, ease: 'none', onUpdate: render }, times.level - 0.5)
    if (payday.outruns && levelShare < 1) {
      const past = (share: number) => levelShare + (1 - levelShare) * share
      tl.to(state, { pay: past(0.94), duration: 1.3, ease: ease.count, onUpdate: render }, times.level)
      tl.to(state, { pay: past(0.975), duration: 0.45, ease: 'none', onUpdate: render }, times.level + 1.3)
      tl.to(state, { pay: 1, duration: 0.05, ease: 'none', onUpdate: render }, times.barLanded - 0.05)
      at.impact(pay, times.barLanded)
    }
    at.pop('.salary-times', times.barLanded + 0.2)
    at.fadeUp('.salary-sentence', times.barLanded + 0.7)
  })

  return (
    <Story story={story} livery="rail" teaser={teaserText(data, 'salary', TEASER)} className="salary">
      <At y={14} h={16} to={38} className="salary-placard">
        <Placard>
          <Counter value={salary.paydays} size="figure" />
        </Placard>
      </At>
      <At y={14} h={16} x={42} to={END} className="salary-words">
        <FittedBlock lines={WORDS} />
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
      {payday && (
        <>
          <At y={63} h={5} to={6 + REST_BAR} className="salary-bar">
            <Placard tone="cream" className="salary-bar-board">
              <span className="salary-bar-label">{BAR_LABELS.rest}</span>
            </Placard>
          </At>
          <At y={70} h={5} to={6 + payday.length} className="salary-bar">
            <Placard tone="cobalt" className="salary-bar-board">
              <span className="salary-bar-label">{BAR_LABELS.payday}</span>
              <Sticker tone="cream" size="note" className="salary-times">
                {payday.sticker}
              </Sticker>
            </Placard>
          </At>
          <At y={78} to={END} className="salary-sentence">
            <Line size="body">{payday.sentence}</Line>
          </At>
        </>
      )}
    </Story>
  )
}
