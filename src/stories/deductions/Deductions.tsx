import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { formatColones } from '../../format'
import type { DeductionsInsight } from '../../insights/types'
import { At, FittedBlock, Line, Placard, Story, Tag, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { closing, cuts, ESTIMATE, line, net, setHalves, SLIP_AFTER, SLIP_BEFORE, slipTag, TEASER, UNSEEN_WORDS, unseen, type Halves } from './copy'
import { AREA, CUT_COLUMN, CUTS, FLOW_VARS, SLIP } from './layout'
import './deductions.css'

/** The first cut starts here; the second one a full cut later. */
const CUT_AT = 3.4
const CUT_SPAN = 3.1
/** Without income tax there is no second cut and everything after it comes this much earlier. */
const NO_CUT = 1.6

export function Deductions({ data }: StoryProps) {
  return data.deductions ? <DeductionsStory deductions={data.deductions} /> : null
}

let ruler: CanvasRenderingContext2D | null = null

/**
 * The closing sentence as its board sets it: on one line when the frame has
 * the room, else its two halves. The board is as wide as its longest line
 * either way, so it is measured: a box whose text wraps by itself keeps the
 * full width.
 */
function useBoardLines([head, tail]: Halves): [RefObject<HTMLParagraphElement | null>, string[]] {
  const text = useRef<HTMLParagraphElement>(null)
  const [lines, setLines] = useState([head, tail])
  useLayoutEffect(() => {
    const element = text.current
    const board = element?.parentElement
    const holder = board?.parentElement
    if (!element || !board || !holder) return
    const measure = () => {
      ruler ??= document.createElement('canvas').getContext('2d')
      if (!ruler) return
      const type = getComputedStyle(element)
      const padding = getComputedStyle(board)
      ruler.font = `${type.fontWeight} ${type.fontSize} ${type.fontFamily}`
      const room = holder.clientWidth - parseFloat(padding.paddingInlineStart) - parseFloat(padding.paddingInlineEnd)
      const next = setHalves([head, tail], (line) => ruler?.measureText(line).width ?? 0, room)
      setLines((old) => (old.join('\n') === next.join('\n') ? old : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(holder)
    document.fonts.addEventListener('loadingdone', measure)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
    }
  }, [head, tail])
  return [text, lines]
}

/** An element's height in px, kept current. The boards take what the stack under them leaves, and the timeline moves them by it. */
function useHeight(): [RefObject<HTMLDivElement | null>, number] {
  const element = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const target = element.current
    if (!target) return
    const read = () => setHeight(Math.round(target.offsetHeight))
    read()
    const observer = new ResizeObserver(read)
    observer.observe(target)
    return () => observer.disconnect()
  }, [])
  return [element, height]
}

function DeductionsStory({ deductions }: { deductions: DeductionsInsight }) {
  const [closingText, closingLines] = useBoardLines(closing(deductions))
  const [boardsBlock, boardsHeight] = useHeight()
  const [lineHead, lineTail] = line(deductions)
  const list = cuts(deductions)
  const total = unseen(deductions)
  const taxed = deductions.rentaCrc > 0
  const shift = taxed ? 0 : NO_CUT
  // The slip's top edge after the cuts: lower by the true height of every strip taken.
  const cutShare = Math.min(0.6, list[0].share + list[1].share)
  const times = { swap: 9.6 - shift, words: 10.2 - shift, count: 10.6 - shift, landed: 13.85 - shift, settle: 16.6 - shift }

  const story = useStoryTimeline({ settle: times.settle, dependencies: [taxed, boardsHeight] }, (tl, at) => {
    const { ease, duration } = at.motion
    const slip = at.select('.ded-slip-board')[0] as HTMLElement | undefined
    const boards = at.select('.ded-cut-board') as HTMLElement[]
    const rules = at.select('.ded-rule')
    if (!slip) return
    // The slip is as tall as the boards block, which the stack under it sizes.
    const slipHeight = boardsHeight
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
        const remark = board.querySelector('.ded-cut-note')
        if (remark) tl.fromTo(remark, { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.fast, ease: 'none' }, start + 0.4)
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
      const dy = from - CUTS[index].y * slipHeight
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
      tl.to(board, { height: CUTS[index].h * slipHeight, backgroundColor: 'var(--color-accent)', duration: 0.3, ease: ease.smoothOut }, slide + 0.5)
      tl.to(content, { autoAlpha: 1, duration: duration.quick, ease: 'none' }, slide + 0.7)
      at.stretch(board.querySelectorAll('.ded-cut-word [data-fit-line]'), slide + 0.7)
      if (amount) {
        const landed = at.count(amount, slide + 0.8, { to: cut.amount, format: formatColones, duration: 1.2, impact: false })
        at.punch(amount ?? [], landed)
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
    <Story story={story} livery="chevron" teaser={TEASER} className="ded">
      {/* One flow: the stack stands on the area's foot and the boards take what it leaves. */}
      <At y={AREA.top} h={AREA.bottom - AREA.top} x={AREA.x} to={AREA.to} className="ded-flow">
        <div className="ded-flow-rows" style={FLOW_VARS as CSSProperties}>
          <div ref={boardsBlock} className="ded-boards">
            <div className="ded-slip">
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
            </div>
            {list.map((cut, index) => (
              <div key={cut.id} className="ded-cut" style={{ '--cut-y': CUTS[index].y, '--cut-h': CUTS[index].h } as CSSProperties}>
                <Placard tone="accent" className="ded-cut-board">
                  <FittedBlock lines={[cut.word]} className="ded-cut-word" />
                  <FittedBlock lines={[{ text: formatColones(cut.amount), max: 75 }]} size="lead" className="ded-cut-amount" />
                  <div className="ded-cut-note">
                    {cut.note.map((text) => (
                      <Tag key={text}>{text}</Tag>
                    ))}
                  </div>
                </Placard>
              </div>
            ))}
          </div>
          <div className="ded-figure">
            <FittedBlock lines={[formatColones(total)]} size="figure" />
          </div>
          <div className="ded-words">
            <FittedBlock lines={[UNSEEN_WORDS]} />
          </div>
          <div className="ded-estimate">
            <Line size="note">{ESTIMATE}</Line>
          </div>
          <div className="ded-line">
            {/* Each half stays whole: on one line with room, else the break falls between them. */}
            <Line size="body">
              <span>{lineHead}</span> <span>{lineTail}</span>
            </Line>
          </div>
          <div className="ded-closing">
            <Placard className="ded-closing-board">
              <p ref={closingText}>
                {closingLines.map((text) => (
                  <span key={text}>{text}</span>
                ))}
              </p>
            </Placard>
          </div>
        </div>
      </At>
    </Story>
  )
}
