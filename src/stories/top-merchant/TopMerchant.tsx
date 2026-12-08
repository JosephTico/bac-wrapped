import { formatColones } from '../../format'
import { At, FittedBlock, Line, Placard, Sticker, Story, Tag, Teaser, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { CARD, categoryLabel, clues, details, FLIP_LABEL, HINT, lines, name, RANK, tag, teaser, topMerchant } from './copy'
import { NameBlock } from './NameBlock'
import { useVisitState } from './visit'
import './top-merchant.css'

/** The storyboard's beats, in seconds. The name is the headline and the turn is its run. */
const BEAT = {
  clues: [3.2, 4.1, 5],
  lift: 5.9,
  turn: 6.4,
  count: 7.6,
  /** 96% of the figure by here, then a crawl to `crawled`, a hold, and the landing. */
  ran: 8.8,
  crawled: 9.2,
  landed: 9.65,
  tag: 10.2,
  lines: [10.7, 11.1],
  settle: 11.6,
  hint: 12,
} as const

export function TopMerchant({ data }: StoryProps) {
  const merchant = topMerchant(data)
  const total = merchant?.total.totalCrc ?? 0
  // Null until the first tap, so the tap's lift never plays on its own.
  const [face, setFace] = useVisitState<'front' | 'second' | null>(null)
  const story = useStoryTimeline({ settle: BEAT.settle, waiting: face === 'second' }, (tl, at) => {
    const { ease, duration } = at.motion
    const faced = BEAT.turn + duration.flip
    // The card arrives on its back; three clues land on it, enough to guess from.
    at.drop('.tm-card', at.reveal)
    at.stretch('.tm-rank [data-fit-line]', at.reveal)
    at.select('.tm-clue').forEach((clue, index) => {
      const time = BEAT.clues[index] ?? BEAT.clues[BEAT.clues.length - 1]
      at.show(clue, time)
      tl.fromTo(clue, { y: -at.cqb(3) }, { y: 0, duration: duration.beat, ease: ease.detent }, time)
    })

    // It lifts and hangs, turns on its vertical axis, and sets down with the impact.
    tl.to('.tm-lift', { y: -at.cqb(2), duration: 0.25, ease: 'power2.out' }, BEAT.lift)
    tl.fromTo('.tm-shadow', { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'none' }, BEAT.lift)
    tl.fromTo('.tm-turn', { rotationY: 180 }, { rotationY: 0, duration: duration.flip, ease: ease.inOut }, BEAT.turn)
    at.stretch('.tm-name [data-fit-line]', BEAT.turn + duration.flip / 2)
    tl.to('.tm-lift', { y: 0, duration: 0.25, ease: ease.detent }, faced - 0.1)
    tl.to('.tm-shadow', { opacity: 0, duration: 0.2, ease: 'none' }, faced - 0.1)
    at.impact('.tm-card', faced, 1.7)
    // Facing forward, its back stops being the rank and becomes the second face.
    tl.set('.tm-first', { autoAlpha: 0 }, faced)
    at.show('.tm-details', faced)
    at.show('.tm-control', faced)

    // The figure waits at zero, runs, crawls, hangs one step short and lands.
    const figure = at.select('.tm-figure [data-fit-line]')[0]
    if (figure) {
      const leg = { format: formatColones, buildUp: false, impact: false }
      tl.call(() => void (figure.textContent = formatColones(0)), [], 0)
      at.count(figure, BEAT.count, { ...leg, to: total * 0.96, duration: BEAT.ran - BEAT.count })
      at.count(figure, BEAT.ran, { ...leg, from: total * 0.96, to: total * 0.992, duration: BEAT.crawled - BEAT.ran, ease: 'none' })
      at.count(figure, BEAT.landed - 0.02, { ...leg, from: total * 0.992, to: total, duration: 0.02 })
      at.impact('.tm-figure', BEAT.landed, 0.6)
    }
    at.fadeUp('.tm-tag', BEAT.tag)
    at.fadeUp('.tm-line', BEAT.lines[0], { stagger: BEAT.lines[1] - BEAT.lines[0] })
    at.fadeUp('.tm-hint', BEAT.hint)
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
                    {/* The claim stays on the front: this is the number one. */}
                    <Sticker tone="ground" className="tm-first-place">
                      {RANK}
                    </Sticker>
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
                    <div className="tm-first">
                      <div className="tm-rank">
                        <FittedBlock lines={[RANK]} size="figure" />
                      </div>
                      <div className="tm-clues">
                        {clues(data, merchant).map((clue) => (
                          <p key={clue} className="tm-clue">
                            {clue}
                          </p>
                        ))}
                      </div>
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
          <At key={line} y={CARD.lines[index]} to={CARD.to} className="tm-line">
            <Line>{line}</Line>
          </At>
        ))}
        <At y={CARD.hint} to={CARD.to} className="tm-hint">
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
