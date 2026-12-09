import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react'
import { formatPercent } from '../../format'
import type { CardStat } from '../../insights/types'
import { At, FittedBlock, kickLivery, Line, Sticker, Story, Tag, Teaser, TouchLabel, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { cards, line, LINE_GAP, placePlan, STACK_TOP, STRIP, TEASER, tilt, TONES, type PlanPlace } from './copy'
import './cards.css'

/** Seconds between one card being dealt and the next. */
const DEAL = 0.25
const COUNT = 0.8

export function Cards({ data }: StoryProps) {
  return data.cards && <View stats={data.cards} banks={data.banks} />
}

function View({ stats, banks }: { stats: CardStat[]; banks: Parameters<typeof cards>[1] }) {
  const list = cards(stats, banks)
  // `order[slot]` is the card in that slot; slot 0 is the front.
  const [order, setOrder] = useState(() => list.map((_, index) => index))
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
              {/* The timeline deals the card with a transform; the tilt lives one level in, where CSS owns it. */}
              <div className="cards-body" data-tone={TONES[index].board}>
                <button
                  type="button"
                  className="cards-hit"
                  aria-label={slot === 0 ? card.label : `Ver ${card.label}`}
                  aria-current={slot === 0 || undefined}
                  aria-disabled={slot === 0 || undefined}
                  onClick={() => {
                    if (slot === 0) return
                    setOrder((old) => [index, ...old.filter((other) => other !== index)])
                    if (!story.reducedMotion) kickLivery(story.scope.current)
                  }}
                >
                  {/* On the first card behind: the front one is already showing. */}
                  {slot === 1 && <TouchLabel story="cards" gesture="open" />}
                </button>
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
                    {card.merchant && <p className="cards-where">{card.merchant}</p>}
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
          )
        })}
        <div className="cards-line" style={{ '--behind': list.length - 1, '--strip': `${STRIP}cqb`, '--gap': `${LINE_GAP}cqb` } as CSSProperties}>
          <Line size="body">
            <span aria-hidden="true">{line(stats).join('')}</span>
          </Line>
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
