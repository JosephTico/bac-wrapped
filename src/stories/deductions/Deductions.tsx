import type { CSSProperties } from 'react'
import { formatColones } from '../../format'
import type { DeductionsInsight, WrappedData } from '../../insights/types'
import { At, FittedBlock, Line, Placard, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { closing, CUT_BOARDS, CUT_COLUMN, cuts, ESTIMATE, line, net, SLIP, SLIP_AFTER, SLIP_BEFORE, slipTag, TEASER, UNSEEN_WORDS, unseen } from './copy'
import './deductions.css'

/** The first cut starts here; the second one a full cut later. */
const CUT_AT = 3.4
const CUT_SPAN = 3.1
/** Without income tax there is no second cut and everything after it comes this much earlier. */
const NO_CUT = 1.6

export function Deductions({ data }: StoryProps) {
  return data.deductions ? <DeductionsStory data={data} deductions={data.deductions} /> : null
}

function DeductionsStory({ data, deductions }: { data: WrappedData; deductions: DeductionsInsight }) {
  const list = cuts(deductions)
  const total = unseen(deductions)
  const taxed = deductions.rentaCrc > 0
  const shift = taxed ? 0 : NO_CUT
  // The slip's top edge after the cuts: lower by the true height of every strip taken.
  const cutShare = Math.min(0.6, list[0].share + list[1].share)
  const times = { swap: 9.6 - shift, words: 10.2 - shift, count: 10.6 - shift, landed: 13.85 - shift, settle: 16.6 - shift }

  const story = useStoryTimeline({ settle: times.settle, dependencies: [taxed] }, (tl, at) => {
    const { ease, duration } = at.motion
    const punch = (target: Element | undefined, time: number) => {
      if (!target) return
      tl.fromTo(target, { scale: 1 }, { scale: 1.07, duration: 0.09, ease: 'power2.out' }, time)
      tl.to(target, { scale: 1, duration: 0.5, ease: ease.detent }, time + 0.09)
    }
    const slip = at.select('.ded-slip-board')[0] as HTMLElement | undefined
    const boards = at.select('.ded-cut-board') as HTMLElement[]
    const rules = at.select('.ded-rule')
    if (!slip) return
    const slipHeight = at.cqb(SLIP.h)
    const tearTo = (px: number) => `inset(${px}px 0 0 0 round var(--story-radius-board))`

    // The slip drops whole.
    at.drop('.ded-slip', at.reveal)
    at.stretch('.ded-before [data-fit-line]', at.reveal)
    at.fadeUp('.ded-before .kit-tag', at.reveal + 0.3)
    tl.set(slip, { clipPath: tearTo(0) }, 0)

    let taken = 0
    list.forEach((cut, index) => {
      const board = boards[index]
      if (!board) return
      const content = board.querySelectorAll('.ded-cut-word [data-fit-line], .ded-cut-amount, .ded-cut-note')
      const amount = board.querySelector('.ded-cut-amount [data-fit-line]')
      const start = CUT_AT + index * CUT_SPAN
      if (cut.amount <= 0) {
        // Nothing to cut: the board drops in at zero with its remark.
        at.drop(board, start)
        tl.fromTo(board.querySelector('.ded-cut-note'), { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.fast, ease: 'none' }, start + 0.4)
        return
      }
      const strip = slipHeight * cut.share
      const from = taken
      taken += strip
      const rule = rules[index]
      // A dashed line draws across the slip at the height of this share, and waits.
      tl.set(rule, { y: taken }, 0)
      tl.fromTo(rule, { autoAlpha: 0, scaleX: 0 }, { autoAlpha: 1, scaleX: 1, duration: 0.5, ease: ease.smoothOut }, start)
      // The strip above the line leaves for the end column: the board starts as that strip.
      const slide = start + 0.8
      const dx = at.cqi(SLIP.x - CUT_COLUMN.x)
      const dy = at.cqb(SLIP.y - CUT_BOARDS[index].y) + from
      tl.set(content, { autoAlpha: 0 }, 0)
      tl.fromTo(board, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.001 }, slide)
      tl.set(rule, { autoAlpha: 0 }, slide)
      tl.set(slip, { clipPath: tearTo(taken) }, slide)
      tl.fromTo(
        board,
        { x: dx, y: dy, width: at.cqi(SLIP.to - SLIP.x), height: strip, backgroundColor: 'var(--color-surface)' },
        { x: 0, y: 0, width: at.cqi(CUT_COLUMN.to - CUT_COLUMN.x), duration: 0.5, ease: ease.roll },
        slide,
      )
      // It turns sun and opens to its board height.
      tl.to(board, { height: at.cqb(CUT_BOARDS[index].h), backgroundColor: 'var(--color-accent)', duration: 0.3, ease: ease.smoothOut }, slide + 0.5)
      tl.to(content, { autoAlpha: 1, duration: duration.quick, ease: 'none' }, slide + 0.7)
      at.stretch(board.querySelectorAll('.ded-cut-word [data-fit-line]'), slide + 0.7)
      if (amount) {
        const landed = at.count(amount, slide + 0.8, { to: cut.amount, format: formatColones, duration: 1.2, impact: false })
        punch(amount, landed)
      }
    })
    tl.set(slip, { clipPath: tearTo(taken) }, times.swap - 0.01)

    // What is left of the slip says what arrived.
    tl.to('.ded-before', { autoAlpha: 0, duration: duration.quick, ease: 'none' }, times.swap)
    tl.fromTo('.ded-after', { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.quick, ease: 'none' }, times.swap + duration.quick)

    // The figure the story is for: the words first, then the count, the hang and the landing.
    const figure = at.select('.ded-figure [data-fit-line]')[0]
    at.land('.ded-words [data-fit-line]', times.words)
    tl.to(boards, { y: -at.cqb(1), rotation: (index) => (index === 0 ? 2 : -2), duration: 0.4, ease: ease.smoothOut }, times.words)
    tl.set(boards, { boxShadow: 'var(--shadow-contact)' }, times.words)
    if (figure) {
      const state = { share: 0 }
      const write = () => {
        figure.textContent = formatColones(Math.round(total * state.share))
      }
      at.show(figure, times.words)
      tl.call(write, [], times.words)
      tl.fromTo(state, { share: 0 }, { share: 0.96, duration: 2.2, ease: ease.count, onUpdate: write }, times.count)
      tl.to(state, { share: 0.992, duration: 0.6, ease: 'none', onUpdate: write }, times.count + 2.2)
      // It hangs one step short while only the livery moves, then lands.
      tl.to(state, { share: 1, duration: 0.02, ease: 'none', onUpdate: write }, times.landed - 0.02)
      at.impact(figure, times.landed, 2)
    }
    tl.to(boards, { y: 0, rotation: 0, duration: 0.3, ease: ease.detent }, times.landed)
    tl.set(boards, { boxShadow: 'none' }, times.landed + 0.3)

    at.fadeUp('.ded-estimate', times.landed + 0.65)
    at.fadeUp('.ded-line', times.landed + 1.25)
    at.drop('.ded-closing', times.landed + 2.05)
    at.kick(times.landed + 2.2)
  })

  return (
    <Story story={story} livery="chevron" teaser={teaserText(data, 'deductions', TEASER)} className="ded">
      <At y={SLIP.y} h={SLIP.h} x={SLIP.x} to={SLIP.to} className="ded-slip">
        <Placard className="ded-slip-board" />
        <div className="ded-slip-text ded-before">
          <FittedBlock lines={[SLIP_BEFORE]} size="title" />
          <Tag>{slipTag(deductions)}</Tag>
        </div>
        <div className="ded-slip-text ded-after" style={{ '--cut': cutShare } as CSSProperties}>
          <FittedBlock lines={SLIP_AFTER} size="title" />
          <FittedBlock lines={[{ text: formatColones(net(deductions)), max: 75 }]} size="lead" className="ded-net" />
        </div>
        <div className="ded-rule" />
        <div className="ded-rule" />
      </At>
      {list.map((cut, index) => (
        <At key={cut.id} y={CUT_BOARDS[index].y} h={CUT_BOARDS[index].h} x={CUT_COLUMN.x} to={CUT_COLUMN.to} className="ded-cut">
          <Placard tone="accent" className="ded-cut-board">
            <FittedBlock lines={[cut.word]} className="ded-cut-word" />
            <FittedBlock lines={[{ text: formatColones(cut.amount), max: 75 }]} size="lead" className="ded-cut-amount" />
            <Tag className="ded-cut-note">{cut.note}</Tag>
          </Placard>
        </At>
      ))}
      <At y={55} h={8} className="ded-figure">
        <FittedBlock lines={[formatColones(total)]} size="figure" />
      </At>
      <At y={63.5} className="ded-words">
        <FittedBlock lines={[UNSEEN_WORDS]} />
      </At>
      <At y={69.5} className="ded-estimate">
        <Tag>{ESTIMATE}</Tag>
      </At>
      <At y={74.5} className="ded-line">
        <Line size="body">{line(deductions)}</Line>
      </At>
      <At y={80} h={6} className="ded-closing">
        <Placard className="ded-closing-board">
          <p>{closing(deductions)}</p>
        </Placard>
      </At>
    </Story>
  )
}
