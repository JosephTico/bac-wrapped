import { formatColones } from '../../format'
import type { SinpeInsight, WrappedData } from '../../insights/types'
import { At, Counter, FittedBlock, Line, Placard, rollDuration, Sticker, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { blank, BOARDS, cash, counters, END, favourite, memoTag, STORY_MEMOS, TEASER, UNIT } from './copy'
import './sinpe.css'

/** Both figures start rolling here; `TE CAYERON` lands this long after `MANDASTE`. */
const ROLL_AT = 3.2
const SECOND_AFTER = 1
const MEMO_EVERY = 0.9
/** Memos on screen at once, when they fit the area. */
const VISIBLE = 4

export function Sinpe({ data }: StoryProps) {
  return data.sinpe ? <SinpeStory data={data} sinpe={data.sinpe} /> : null
}

function SinpeStory({ data, sinpe }: { data: WrappedData; sinpe: SinpeInsight }) {
  // Least memorable first, so the best ones arrive last and are the ones left on screen.
  const memos = sinpe.memos.slice(0, STORY_MEMOS).reverse()
  const figures = counters(sinpe)
  const favouriteLine = favourite(sinpe)
  const lines = [favouriteLine?.join(''), cash(sinpe), blank(sinpe)].filter((line): line is string => typeof line === 'string')

  // Which side wins is the question: one lands, the other keeps spinning a second longer.
  const firstLanded = ROLL_AT + rollDuration(String(figures[0].count).length)
  const landed = firstLanded + SECOND_AFTER
  const memosAt = landed + 1.3
  const linesAt = memosAt + MEMO_EVERY * memos.length + 0.2

  const story = useStoryTimeline({ settle: linesAt + 0.4 * lines.length + 0.4, dependencies: [memos.length, lines.length, landed] }, (tl, at) => {
    const { ease, duration } = at.motion
    const boards = at.select('.sinpe-counter')
    at.drop(boards, at.reveal)
    at.stretch('.sinpe-counter [data-fit-line]', at.reveal, { stagger: 0 })
    at.show('.sinpe-counter [data-cell-strip]', ROLL_AT)
    const [sent, received] = at.select('.sinpe-counter [data-counter]')
    if (sent && received) {
      at.roll(sent, ROLL_AT, { impact: false })
      tl.fromTo(boards[0], { scale: 1 }, { scale: 1.07, duration: 0.09, ease: 'power2.out' }, firstLanded)
      tl.to(boards[0], { scale: 1, duration: 0.5, ease: ease.detent }, firstLanded + 0.09)
      at.roll(received, ROLL_AT, { duration: landed - ROLL_AT, impact: false })
      at.impact(boards[1], landed, 1.6)
    }
    at.fadeUp('.sinpe-total', landed + 0.6)

    const area = at.select('.sinpe-memos')[0] as HTMLElement | undefined
    const rows = at.select('.sinpe-memo') as HTMLElement[]
    const room = area?.clientHeight ?? 0
    const gap = at.cqb(2.6)
    const lifted = rows.map(() => 0)
    const gone = rows.map(() => false)
    rows.forEach((row, index) => {
      const time = memosAt + index * MEMO_EVERY
      tl.fromTo(row, { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.quick, ease: 'none' }, time)
      tl.fromTo(row.firstElementChild, { y: -at.cqb(6) }, { y: 0, duration: duration.beat, ease: ease.detent }, time)
      // Everything before it moves up by its height; what no longer fits leaves through the top.
      let lift = row.offsetHeight + gap
      let full = false
      for (let earlier = index - 1; earlier >= 0; earlier--) {
        const other = rows[earlier]
        if (gone[earlier]) continue
        full ||= index - earlier >= VISIBLE || lift + other.offsetHeight > room
        if (full) {
          gone[earlier] = true
          tl.fromTo(other, { y: -lifted[earlier] }, { y: -(lift + at.cqb(6)), autoAlpha: 0, duration: duration.fast, ease: 'power2.in', immediateRender: false }, time)
          continue
        }
        tl.fromTo(other, { y: -lifted[earlier] }, { y: -lift, duration: duration.beat, ease: ease.smoothOut, immediateRender: false }, time)
        if (index - earlier === 1) tl.fromTo(other, { '--memo-dim': 0 }, { '--memo-dim': 1, duration: duration.fast, ease: 'none' }, time)
        lifted[earlier] = lift
        lift += other.offsetHeight + gap
      }
    })
    // The last memo to land is the most memorable one: the livery answers it.
    if (rows.length > 0) at.kick(memosAt + (rows.length - 1) * MEMO_EVERY + 0.15)
    at.fadeUp('.sinpe-line', linesAt, { stagger: 0.4 })
  })

  return (
    <Story story={story} livery="rail" teaser={teaserText(data, 'sinpe', TEASER)} className="sinpe">
      {figures.map((figure, index) => (
        <At key={figure.side} y={14} h={17} x={BOARDS[index].x} to={BOARDS[index].to} className="sinpe-counter">
          <Placard className={`sinpe-counter-board sinpe-${figure.side}`}>
            <FittedBlock lines={[figure.word]} size="lead" />
            <Counter value={figure.count} size="headline" />
            <FittedBlock lines={[UNIT]} size="title" />
          </Placard>
        </At>
      ))}
      {figures.map((figure, index) => (
        <At key={figure.side} y={32.5} x={BOARDS[index].x} to={BOARDS[index].to} className="sinpe-total">
          <Tag>{figure.amount}</Tag>
        </At>
      ))}
      <At y={36} h={35} to={END} className="sinpe-memos">
        {memos.map((memo, index) => (
          <div key={index} className="sinpe-memo" data-direction={memo.direction}>
            <div className="sinpe-board">
              <Sticker tone="accent" size="note" className="sinpe-amount">
                {formatColones(memo.amount)}
              </Sticker>
              <p className="sinpe-text">{memo.detail}</p>
              <Tag>{memoTag(memo)}</Tag>
            </div>
          </div>
        ))}
      </At>
      <At y={74.5} to={END} className="sinpe-lines">
        {lines.map((line) => (
          <Line key={line} size="body" className="sinpe-line">
            {line}
          </Line>
        ))}
      </At>
    </Story>
  )
}
