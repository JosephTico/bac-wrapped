import { At, FittedBlock, Line, Livery, Placard, Story, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { BOARD, decoys, opener, persona, TEASER, titleLines } from './copy'
import './persona.css'

/** The blind runs from here until the last decoy hangs half out of the window; then the title lands. */
const BLIND_AT = 3
const HANG_AT = 7
const TITLE_AT = 7.6
/** Seconds per name at the start and at the end of the run, before scaling to fill it. */
const PACE = [0.1, 0.8] as const

export function Persona({ data }: StoryProps) {
  const { title, reason } = persona(data)
  // The window starts empty; the real title is the last cell of the strip.
  const names = ['', ...decoys(title), title]

  const story = useStoryTimeline({ settle: 9.2, livery: 'manual', dependencies: [names.length] }, (tl, at) => {
    const { ease } = at.motion
    at.draw(0.2, at.select('[data-livery="sweep"] [data-livery-band]'))
    at.fadeUp('.persona-opener', at.reveal)
    at.drop('.persona-board', at.reveal)

    // The blind: one strip of names travelling up through the window, each step slower than the last.
    const strip = at.select('.persona-strip')[0]
    const last = names.length - 1
    const steps = last - 1
    const raw = Array.from({ length: steps }, (_, step) => PACE[0] + ((PACE[1] - PACE[0]) * step) / Math.max(1, steps - 1))
    const scale = (HANG_AT - BLIND_AT) / raw.reduce((sum, seconds) => sum + seconds, 0)
    let time = BLIND_AT
    let sharp = BLIND_AT
    raw.forEach((seconds, step) => {
      const duration = seconds * scale
      tl.fromTo(strip, { yPercent: -100 * step }, { yPercent: -100 * (step + 1), duration, ease: step === steps - 1 ? 'power2.out' : 'none', immediateRender: step === 0 }, time)
      time += duration
      if (seconds < 0.3) sharp = time
    })
    // 3px of vertical blur while the names are too fast to read.
    tl.set(strip, { filter: 'url(#persona-roll-blur)' }, BLIND_AT)
    tl.set(strip, { filter: 'none' }, sharp)

    // The last decoy hangs half out of the window; then the title lands with the strongest impact of the Wrapped.
    tl.to(strip, { yPercent: -100 * (last - 0.5), duration: 0.3, ease: 'power2.out' }, HANG_AT)
    tl.to(strip, { yPercent: -100 * last, duration: 0.5, ease: ease.detent }, TITLE_AT - 0.25)
    at.show('.persona-sun', TITLE_AT - 0.1)
    at.draw(TITLE_AT, at.select('[data-livery="second"] [data-livery-band]'))
    at.impact('.persona-board', TITLE_AT, 2)
    at.fadeUp('.persona-reason', 8.4)
  })

  return (
    <Story story={story} livery="sweep" teaser={teaserText(data, 'persona', TEASER)} className="persona">
      <Livery pattern="arc" name="second" />
      <At y={14} to={BOARD.to} className="persona-opener">
        <Line>{opener(data)}</Line>
      </At>
      <At y={BOARD.y} h={BOARD.h} to={BOARD.to} className="persona-board">
        <Placard className="persona-placard">
          <Placard tone="sun" className="persona-sun" />
          <div className="persona-strip">
            {names.map((name, index) => {
              const { lines, size } = titleLines(name)
              return (
                <div key={index} className="persona-cell" data-title={index === names.length - 1 || undefined}>
                  {name && <FittedBlock lines={lines} size={size} />}
                </div>
              )
            })}
          </div>
          <svg className="persona-defs" aria-hidden="true">
            <filter id="persona-roll-blur" x="-10%" y="-30%" width="120%" height="160%">
              <feGaussianBlur stdDeviation="0 3" />
            </filter>
          </svg>
        </Placard>
      </At>
      <At y={54} className="persona-reason">
        <Line size="body">{reason}</Line>
      </At>
    </Story>
  )
}
