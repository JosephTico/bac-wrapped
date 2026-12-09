import gsap from 'gsap'
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { formatPercent } from '../../format'
import type { CardStat } from '../../insights/types'
import { At, FittedBlock, kickLivery, Line, Sticker, Story, Tag, Teaser, TouchLabel, useStoryTimeline, useVisitState } from '../kit'
import { Marquee } from '../kit/Marquee'
import { cue, silent } from '../../sound'
import type { StoryProps } from '../types'
import { cards, line, LINE_GAP, placePlan, STACK_TOP, STRIP, TEASER, tilt, TONES, type PlanPlace } from './copy'
import './cards.css'

/** Seconds between one card being dealt and the next. */
const DEAL = 0.25
const COUNT = 0.8
/**
 * Seconds the tapped card takes to come out from under the stack, and then to
 * go over it to the front. The pull answers the tap at once and slows into the
 * turn; the way over starts from that stop and lands softly.
 */
const PULL = 0.16
const OVER = 0.42
/** How far past the card above it the tapped card comes out, as a share of its width: room for both tilts. */
const CLEAR = 0.05
/** How much the card grows while it is carried over the stack. */
const LIFT = 0.04
/** The card in flight lands this many times faster when another one is tapped. */
const HURRY = 4

export function Cards({ data }: StoryProps) {
  return data.cards && <View stats={data.cards} banks={data.banks} />
}

function View({ stats, banks }: { stats: CardStat[]; banks: Parameters<typeof cards>[1] }) {
  const list = cards(stats, banks)
  // `order[slot]` is the card in that slot; slot 0 is the front.
  const [order, setOrder] = useVisitState(list.map((_, index) => index))
  const landed = 2.6 + DEAL * (list.length - 1) + 0.6
  // The line waits for the count: 4.6 with two cards, a little later with more.
  const closing = Math.max(4.6, landed + COUNT + 0.2)
  const story = useStoryTimeline({ settle: closing + 0.4, dependencies: [list.length] }, (tl, at) => {
    const { duration, ease } = at.motion
    const dealt = at.select('.cards-card')
    // Dealt from the bottom edge, the last card first, each turning into its tilt.
    dealt.forEach((card, index) => {
      tl.fromTo(card, { y: at.cqb(100), rotation: index % 2 === 0 ? -14 : 14 }, { y: 0, rotation: 0, duration: duration.beat, ease: ease.detent }, at.reveal + DEAL * (dealt.length - 1 - index))
    })
    at.kick(landed - 0.15)
    const figure = dealt[0].querySelector('[data-fit-line]')
    if (figure) at.count(figure, landed, { to: list[0].share * 100, duration: COUNT, format: (value) => formatPercent(value / 100) })
    const behind = dealt.slice(1).flatMap((card) => Array.from(card.querySelectorAll('.cards-foot')))
    if (behind.length > 0) at.fadeUp(behind, landed + 0.2, { stagger: 0.12 })
    // Each product name is mounted as a sticker and as a line; the measured placement shows one.
    const stickers = at.select('.cards-top .kit-sticker')
    if (stickers.length > 0) at.pop(stickers, landed + COUNT, { stagger: 0.08 })
    const names = at.select('.cards-plan')
    if (names.length > 0) at.fadeUp(names, landed + COUNT)
    at.fadeUp(dealt[0].querySelectorAll('.cards-foot :is(.kit-tag, .cards-where)'), landed + COUNT + 0.1)
    at.fadeUp('.cards-line', closing)
    at.touch(closing + 0.4)
  })
  const plans = usePlans(story.scope, list.map((card) => `${card.label}|${card.plan}`).join('\n'))
  const front = list[order[0]]
  const flight = useRef<gsap.core.Timeline | null>(null)
  const queued = useRef<number | null>(null)
  const shown = useRef(order)

  const bring = (index: number) => {
    // Not while the cards are still being dealt.
    if ((story.timeline()?.time() ?? 0) < landed) return
    if (flight.current?.isActive()) {
      // One move at a time: the card in flight lands fast, then this one goes.
      queued.current = index
      flight.current.timeScale(HURRY)
      return
    }
    if (order[0] === index) return
    cue('choose')
    setOrder([index, ...order.filter((other) => other !== index)])
  }

  /**
   * The order has changed and the cards already sit in their new places. One
   * sequence takes them there from the old ones: the tapped card slides down
   * out from under the stack until it is clear of the card above it, changes
   * depth there, where nothing covers it, and is carried over the stack to the
   * front while the cards it passed settle one place back.
   */
  const move = (from: number[]) => {
    const root = story.scope.current
    if (!root) return
    const dealt = Array.from(root.querySelectorAll<HTMLElement>('.cards-card'))
    const places = dealt.map((card) => {
      const style = getComputedStyle(card)
      return { x: parseFloat(style.left), y: parseFloat(style.top) }
    })
    // Where each slot sits, read from the card that is in it now.
    const slots = order.map((card) => places[card])
    const tapped = dealt[order[0]]
    const mover = tapped.firstElementChild
    const was = from.indexOf(order[0])
    const x = slots[was].x - slots[0].x
    const y = slots[was].y - slots[0].y
    const out = slots[was - 1].y + tapped.offsetHeight + tapped.offsetWidth * CLEAR - slots[was].y
    const under = Number(getComputedStyle(dealt[order[was]]).zIndex) - 1

    // Out from under, from the first frame: still below the cards that were in front of it, already above the ones behind.
    gsap.set(tapped, { zIndex: under })
    const tl = gsap.timeline({
      onComplete: () => {
        gsap.set(tapped, { clearProps: 'zIndex' })
        flight.current = null
        const next = queued.current
        queued.current = null
        if (next !== null) bring(next)
      },
    })
    flight.current = tl
    tl.fromTo(mover, { x, y, rotation: tilt(was) - tilt(0), scale: 1, '--lift': 0 }, { y: y + out, rotation: 0, duration: PULL, ease: 'power1.out' }, 0)
    // Clear of every card and at rest: the one moment its depth can change unseen.
    tl.set(tapped, { zIndex: 30 }, PULL)
    tl.to(mover, { x: 0, y: 0, duration: OVER, ease: 'power2.out' }, PULL)
    tl.to(mover, { scale: 1 + LIFT, '--lift': 1, duration: OVER * 0.4, ease: 'power1.out' }, PULL)
    tl.to(mover, { scale: 1, '--lift': 0, duration: OVER * 0.6, ease: 'power2.in' }, PULL + OVER * 0.4)
    // The cards it passed hold still while it comes out, then settle one place back under it.
    for (let slot = 0; slot < was; slot += 1) {
      tl.fromTo(
        dealt[from[slot]].firstElementChild,
        { x: slots[slot].x - slots[slot + 1].x, y: slots[slot].y - slots[slot + 1].y, rotation: tilt(slot) - tilt(slot + 1) },
        { x: 0, y: 0, rotation: 0, duration: OVER, ease: 'power2.out' },
        PULL,
      )
    }
    tl.call(kickLivery, [root], PULL + OVER * 0.8)
  }

  useLayoutEffect(() => {
    const from = shown.current
    if (from === order) return
    shown.current = order
    // A move still in flight lands where it was going before anything else moves.
    queued.current = null
    if (flight.current?.isActive()) flight.current.progress(1)
    // Only a card brought to the front travels, on a stack that has landed: a reset on a replay or on leaving is instant, and so is every change under reduced motion.
    const rest = from.filter((card) => card !== order[0])
    const brought = from[0] !== order[0] && order.length === from.length && order.slice(1).every((card, slot) => card === rest[slot])
    if (brought && story.active && !story.reducedMotion && (story.timeline()?.time() ?? 0) >= landed) story.contextSafe(move)(from)
  })

  return (
    <Story story={story} livery="chevron" className="cards">
      {/* The story has controls, so its visual layer is exposed: the teaser and the line are already in the text alternative. */}
      <div aria-hidden="true">
        <Teaser>{TEASER}</Teaser>
      </div>
      <At y={STACK_TOP} to={84} className="cards-stack">
        {list.map((card, index) => {
          const slot = order.indexOf(index)
          const plan = plans[index]
          return (
            <div key={card.id} className="cards-card" style={{ '--slot': slot, '--strip': `${STRIP}cqb`, '--tilt': `${tilt(slot)}deg` } as CSSProperties}>
              {/* Three levels, one owner each: the timeline deals the card, a tap moves `cards-move`, CSS tilts the body. */}
              <div className="cards-move">
              <div className="cards-body" data-tone={TONES[index].board}>
                {/* One of a set of toggles: the card in front is the pressed one, so focus stays on a card brought forward. */}
                <button type="button" className="cards-hit" aria-label={card.label} aria-pressed={slot === 0} {...silent} onClick={() => slot > 0 && bring(index)} />
                <div
                  className="cards-face"
                  aria-hidden="true"
                  data-plan={plan?.where}
                  style={plan?.where === 'beside' ? ({ '--plan-stretch': plan.stretch } as CSSProperties) : undefined}
                >
                  <div className="cards-head">
                    <div className="cards-top">
                      <span className="cards-label">{card.label}</span>
                      {card.plan && (
                        <Sticker size="note" tone={TONES[index].sticker}>
                          {card.plan}
                        </Sticker>
                      )}
                    </div>
                    {card.plan && <Tag className="cards-plan">{card.plan}</Tag>}
                  </div>
                  <div className="cards-foot">
                    <div className="cards-row">
                      <div className="cards-figure">
                        <FittedBlock lines={[card.figure]} />
                      </div>
                      <Tag>{card.count}</Tag>
                    </div>
                    {card.merchant && <Marquee className="cards-where">{card.merchant}</Marquee>}
                  </div>
                  {card.plan && (
                    <>
                      <span className="cards-ruler" data-ruler="wide">
                        <Sticker size="note">{card.plan}</Sticker>
                      </span>
                      <span className="cards-ruler" data-ruler="narrow">
                        <Sticker size="note">{card.plan}</Sticker>
                      </span>
                      <span className="cards-ruler" data-ruler="line">
                        {card.plan}
                      </span>
                    </>
                  )}
                </div>
              </div>
              </div>
            </div>
          )
        })}
        <div className="cards-line" style={{ '--behind': list.length - 1, '--strip': `${STRIP}cqb`, '--gap': `${LINE_GAP}cqb` } as CSSProperties}>
          <Line size="body">
            <span aria-hidden="true">{line(stats).join('')}</span>
          </Line>
          {/* Under the line, with room between them: a tap on it brings the first card behind to the front. */}
          {order.length > 1 && <TouchLabel story="cards" gesture="open" place="flow" onTap={() => bring(order[1])} />}
        </div>
      </At>
      <p className="visually-hidden" role="status">
        {front.label}
      </p>
    </Story>
  )
}

/**
 * Measures each card's strip and decides where its product name goes, in the
 * cards' own order. Re-measures when the frame resizes and when the fonts
 * arrive. `signature` changes when a name or a product does.
 */
function usePlans(scope: RefObject<HTMLDivElement | null>, signature: string): PlanPlace[] {
  const [plans, setPlans] = useState<PlanPlace[]>([])

  useLayoutEffect(() => {
    const root = scope.current
    if (!root) return
    // Computed widths, not client rects: the cards are dealt with a transform and sit tilted.
    const width = (element: Element | null) => (element ? parseFloat(getComputedStyle(element).width) : 0)
    const measure = () => {
      const next = Array.from(root.querySelectorAll('.cards-face'), (face): PlanPlace => {
        const top = face.querySelector('.cards-top')
        const inner = width(top)
        if (!top || !(inner > 0) || !face.querySelector('[data-ruler]')) return { where: 'none' }
        return placePlan({
          inner,
          room: inner - width(top.querySelector('.cards-label')) - parseFloat(getComputedStyle(top).columnGap),
          wide: width(face.querySelector('[data-ruler="wide"]')),
          narrow: width(face.querySelector('[data-ruler="narrow"]')),
          line: width(face.querySelector('[data-ruler="line"]')),
        })
      })
      setPlans((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    document.fonts.addEventListener('loadingdone', measure)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
    }
  }, [scope, signature])

  return plans
}
