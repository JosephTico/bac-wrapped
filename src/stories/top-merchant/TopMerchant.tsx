import { formatColones } from '../../format'
import { At, FittedBlock, Line, Placard, Sticker, Story, Tag, Teaser, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { CARD, categoryLabel, details, FLIP_LABEL, HINT, lines, name, RANK, tag, teaser, topMerchant } from './copy'
import { NameBlock } from './NameBlock'
import { useVisitState } from './visit'
import './top-merchant.css'

/** The card hangs on its back until here, then turns to its front. */
const TURN = 4

export function TopMerchant({ data }: StoryProps) {
  const merchant = topMerchant(data)
  const total = merchant?.total.totalCrc ?? 0
  // Null until the first tap, so the tap's lift never plays on its own.
  const [face, setFace] = useVisitState<'front' | 'second' | null>(null)
  const story = useStoryTimeline({ settle: 7.3, waiting: face === 'second' }, (tl, at) => {
    const { ease, duration } = at.motion
    const faced = TURN + duration.flip
    at.drop('.tm-card', at.reveal)
    at.stretch('.tm-rank [data-fit-line]', at.reveal)
    at.kick(at.reveal + 0.3)
    // It lifts, turns on its vertical axis and sets down.
    tl.to('.tm-lift', { y: -at.cqb(2), duration: 0.25, ease: 'power2.out' }, TURN - 0.25)
    tl.fromTo('.tm-shadow', { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'none' }, TURN - 0.25)
    tl.fromTo('.tm-turn', { rotationY: 180 }, { rotationY: 0, duration: duration.flip, ease: ease.inOut }, TURN)
    at.stretch('.tm-name [data-fit-line]', TURN + duration.flip / 2)
    tl.to('.tm-lift', { y: 0, duration: 0.3, ease: ease.detent }, faced - 0.1)
    tl.to('.tm-shadow', { opacity: 0, duration: 0.2, ease: 'none' }, faced - 0.1)
    at.kick(faced)
    at.nudge(faced + 0.1, 0.6)
    // Facing forward, its back stops being the rank and becomes the second face.
    tl.set('.tm-rank', { autoAlpha: 0 }, faced)
    at.show('.tm-details', faced)
    at.show('.tm-control', faced)

    at.show('.tm-figure', faced + 0.4)
    // The figure builds up and lands with its own hit; what it counts follows.
    const counted = at.count('.tm-figure [data-fit-line]', faced + 0.4, { to: total, duration: 1.2, format: formatColones })
    at.fadeUp('.tm-tag', counted + 0.25)
    at.fadeUp('.tm-line', counted + 0.55, { stagger: 0.3 })
    at.fadeUp('.tm-hint', counted + 1.6)
  })
  if (!merchant) return null

  const label = categoryLabel(data, merchant)
  const second = details(data, merchant)
  const turned = face === 'second'
  const [count, dates] = tag(merchant)

  return (
    <Story story={story} livery="rail">
      <div className="tm-visual" data-face={face ?? undefined} aria-hidden="true">
        <Teaser>{teaserText(data, 'top-merchant', teaser(data))}</Teaser>
        <At y={CARD.y} h={CARD.h} x={CARD.x} to={CARD.to} className="tm-card">
          <div className="tm-shadow" />
          <div className="tm-lift">
            <div className="tm-turn">
              <div className="tm-flip">
                <div className="tm-face">
                  <Placard holes className="tm-front">
                    <div className="tm-name">
                      <NameBlock text={name(merchant)} sizes={['figure', 'headline', 'title', 'lead']} />
                    </div>
                    {/* The card's own colours turned over: the board's colour with its ink. */}
                    {label && <Sticker tone="ground">{label}</Sticker>}
                    <div className="tm-figure">
                      <FittedBlock lines={[formatColones(total)]} />
                    </div>
                    <Tag className="tm-tag">
                      <span>{count}</span>
                      <span>{dates}</span>
                    </Tag>
                  </Placard>
                </div>
                <div className="tm-face tm-face-back">
                  <Placard holes className="tm-back">
                    <div className="tm-rank">
                      <FittedBlock lines={[RANK]} size="figure" />
                    </div>
                    <div className="tm-details">
                      {second.map(([what, value]) => (
                        <p key={what}>
                          {what}
                          <strong>{value}</strong>
                        </p>
                      ))}
                    </div>
                  </Placard>
                </div>
              </div>
            </div>
          </div>
        </At>
        {lines(merchant).map((line, index) => (
          <At key={line} y={67 + index * 5} to={CARD.to} className="tm-line">
            <Line>{line}</Line>
          </At>
        ))}
        <At y={80} to={CARD.to} className="tm-hint">
          <Line size="body">{HINT}</Line>
        </At>
      </div>

      <At y={CARD.y} h={CARD.h} x={CARD.x} to={CARD.to} className="tm-control">
        <button type="button" className="tm-button" aria-label={FLIP_LABEL} aria-pressed={turned} onClick={() => setFace(turned ? 'front' : 'second')} />
      </At>
      <p className="visually-hidden" aria-live="polite">
        {turned && second.map(([what, value]) => `${what}: ${value}.`).join(' ')}
      </p>
    </Story>
  )
}
