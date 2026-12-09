import type { CSSProperties } from 'react'
import { SITE_HOST } from '../../site'
import { At, FittedBlock, Story, useStoryTimeline } from '../kit'
import { Marquee } from '../kit/Marquee'
import { silent, sound } from '../../sound'
import type { StoryProps } from '../types'
import { BUTTONS, categories, FOOT, HEADINGS, merchants, route, stats, titleLines } from './copy'
import { TICKET } from './layout'
import './summary.css'

const PERFORATIONS = TICKET.perforations
/** The ticket's measures as custom properties: the stylesheet lays it out with the numbers the poster draws with. */
const MEASURES = {
  '--head': PERFORATIONS[0],
  '--foot': 1 - PERFORATIONS[1],
  '--hole': `${TICKET.hole}cqi`,
  '--pad': `${TICKET.pad}cqi`,
  '--column-gap': `${TICKET.columnGap}cqi`,
  '--route': `${TICKET.route}cqi`,
  '--heading': `${TICKET.heading}cqi`,
  '--heading-block': `${TICKET.headingBlock}cqi`,
  '--stat-unit-gap': `${TICKET.statUnitGap}cqi`,
  '--stat-gap': `${TICKET.statGap}cqi`,
} as CSSProperties
/** The feed: 1.2 s in all, with a printer's pause at each perforation. */
const FEED_AT = 0.7
const FEED = 1.2
const PAUSE = 0.08

export function Summary({ data }: StoryProps) {
  const names = merchants(data)
  const groups = categories(data)
  const figures = stats(data)

  const story = useStoryTimeline({ teaser: false, settle: 4, dependencies: [figures.length] }, (tl, at) => {
    const { ease, duration, stagger } = at.motion
    const ticket = at.select('.summary-ticket')[0]
    // It feeds down from above the frame, foot first, and stops as each perforation clears the top edge.
    const [top, height] = [at.cqb(TICKET.y), at.cqb(TICKET.h)]
    const stops = [-(top + height), ...PERFORATIONS.toReversed().map((share) => -(top + height * share)), 0]
    const moving = FEED - PAUSE * PERFORATIONS.length
    let time = FEED_AT
    for (let leg = 0; leg < stops.length - 1; leg++) {
      const seconds = (moving * (stops[leg + 1] - stops[leg])) / (top + height)
      tl.fromTo(ticket, { y: stops[leg] }, { y: stops[leg + 1], duration: seconds, ease: ease.roll, immediateRender: leg === 0 }, time)
      time += seconds + PAUSE
    }
    at.kick(FEED_AT + FEED - 0.1)

    const print = (lines: Element[], when: number) => {
      tl.fromTo(lines, { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.quick, ease: 'none', stagger: stagger.line }, when)
      at.stretch(lines, when)
    }
    print(at.select('.summary-route [data-fit-line]'), 2)
    print(at.select('.summary-title [data-fit-line]'), 2.3)
    at.fadeUp('.summary-heading', 2.6)
    at.fadeUp('.summary-entry', 2.6, { stagger: stagger.row })
    at.fadeUp('.summary-stat', 3.2, { stagger: stagger.row })
    for (const stat of figures) {
      const figure = at.select(`[data-stat="${stat.id}"] [data-fit-line]`)[0]
      // One impact for the four: the amount spent carries it.
      if (stat.count && figure) at.count(figure, 3.2, { ...stat.count, duration: 0.6, impact: stat.id === 'spent' })
    }
    at.fadeUp('.summary-foot', 3.5)
    tl.to(ticket, { rotation: TICKET.tilt, duration: duration.fast, ease: ease.smoothOut }, at.settle)
    at.fadeUp('.summary-actions', at.settle)
  })

  return (
    <Story story={story} livery="rail" className="summary">
      <At y={TICKET.y} h={TICKET.h} x={TICKET.x} to={TICKET.to}>
        {/* The text alternative carries the ticket; only the buttons below are exposed. */}
        <div className="summary-ticket" aria-hidden="true" style={MEASURES}>
          <div className="summary-route">
            <FittedBlock lines={[route(data)]} size="figure" />
          </div>
          <div className="summary-body">
            <div className="summary-title">
              <FittedBlock lines={titleLines(data)} size="title" />
            </div>
            {(names.length > 0 || groups.length > 0) && (
              <div className="summary-columns">
                {names.length > 0 && (
                  <div className="summary-column">
                    <p className="summary-heading">{HEADINGS.merchants}</p>
                    {names.map((name, index) => (
                      <p key={index} className="summary-entry">
                        <span className="summary-rank">{index + 1}</span>
                        <Marquee className="summary-name">{name}</Marquee>
                      </p>
                    ))}
                  </div>
                )}
                {groups.length > 0 && (
                  <div className="summary-column">
                    <p className="summary-heading">{HEADINGS.categories}</p>
                    {groups.map((group, index) => (
                      <p key={index} className="summary-entry">
                        <span className="summary-rank">{index + 1}</span>
                        <Marquee className="summary-name">{group.label}</Marquee>
                        <span>{group.share}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
            {figures.length > 0 && (
              <div className="summary-stats">
                {figures.map((stat) => (
                  <div key={stat.id} className="summary-stat" data-stat={stat.id}>
                    <FittedBlock lines={[{ text: stat.figure, max: 75 }]} size="title" className="summary-figure" />
                    <p className="summary-unit">{stat.unit}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
          <p className="summary-foot">
            <span>{FOOT}</span>
            <span className="summary-host">{SITE_HOST}</span>
          </p>
        </div>
      </At>
      <At y={84} h={12} x={TICKET.x} to={TICKET.to} className="summary-actions">
        <div className="summary-row">
          <button type="button" className="summary-button" data-kind="primary" {...sound('sheet-open')} onClick={story.actions.share}>
            {BUTTONS.share}
          </button>
          {/* The player plays the cue of the turn back to the first story. */}
          <button type="button" className="summary-button" data-kind="quiet" {...silent} onClick={() => story.actions.goTo('cover')}>
            {BUTTONS.again}
          </button>
        </div>
        <button type="button" className="summary-link" {...sound('start-over')} onClick={story.actions.startOver}>
          {BUTTONS.startOver}
        </button>
      </At>
    </Story>
  )
}
