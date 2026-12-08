import { useState, type CSSProperties } from 'react'
import { formatPercent } from '../../format'
import type { CardStat } from '../../insights/types'
import { At, FittedBlock, kickLivery, Line, Sticker, Story, Tag, Teaser, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { cards, line, LINE_GAP, STACK_TOP, STRIP, TEASER, tilt, TONES } from './copy'
import './cards.css'

/** Seconds between one card being dealt and the next. */
const DEAL = 0.25
const COUNT = 0.8

export function Cards({ data }: StoryProps) {
  return data.cards && <View data={data} stats={data.cards} />
}

function View({ data, stats }: StoryProps & { stats: CardStat[] }) {
  const list = cards(stats)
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
    const plans = at.select('.cards-card .kit-sticker')
    if (plans.length > 0) at.pop(plans, landed + COUNT, { stagger: 0.08 })
    at.fadeUp(dealt[0].querySelectorAll('.cards-foot .kit-tag'), landed + COUNT + 0.1)
    at.fadeUp('.cards-line', closing)
  })
  const front = list[order[0]]

  return (
    <Story story={story} livery="chevron" className="cards">
      {/* The story has controls, so its visual layer is exposed: the teaser and the line are already in the text alternative. */}
      <div aria-hidden="true">
        <Teaser>{teaserText(data, 'cards', TEASER)}</Teaser>
      </div>
      <At y={STACK_TOP} to={84} className="cards-stack">
        {list.map((card, index) => {
          const slot = order.indexOf(index)
          return (
            <div key={card.id} className="cards-card" style={{ '--slot': slot, '--strip': `${STRIP}cqb`, '--tilt': `${tilt(slot)}deg` } as CSSProperties}>
              {/* The timeline deals the card with a transform; the tilt lives one level in, where CSS owns it. */}
              <div className="cards-body" data-tone={TONES[index].board}>
                <button
                  type="button"
                  className="cards-hit"
                  aria-label={slot === 0 ? `${card.label}, al frente` : `Traer al frente: ${card.label}`}
                  aria-disabled={slot === 0 || undefined}
                  onClick={() => {
                    if (slot === 0) return
                    setOrder((old) => [index, ...old.filter((other) => other !== index)])
                    if (!story.reducedMotion) kickLivery(story.scope.current)
                  }}
                />
                <div className="cards-face" aria-hidden="true">
                  <div className="cards-top">
                    <span className="cards-label">{card.label}</span>
                    {card.plan && (
                      <Sticker size="note" tone={TONES[index].sticker}>
                        {card.plan}
                      </Sticker>
                    )}
                  </div>
                  <div className="cards-foot">
                    <div className="cards-row">
                      <div className="cards-figure">
                        <FittedBlock lines={[card.figure]} />
                      </div>
                      <Tag>{card.count}</Tag>
                    </div>
                    {card.merchant && <Tag className="cards-tag">{card.merchant}</Tag>}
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
        </div>
      </At>
      <p className="visually-hidden" role="status">
        {`Al frente: ${front.label}`}
      </p>
    </Story>
  )
}
