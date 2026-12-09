import type { CSSProperties } from 'react'
import type { TravelInsight } from '../../insights/types'
import { At, FittedBlock, NameBlock, Placard, Story, Tag, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { header, layout, more, places, TEASER } from './copy'
import './travel.css'

/** The blind: when it drops, how long each destination shows, and the hold on the last. */
const BLIND = 2.6
const EACH = 0.5
const HOLD = 0.2
/** Seconds per leg of the route line, and between one row and the next. */
const LEG = 0.3
const BLIND_TOP = 30
/** What a place's name may step down to in its row, by the list's size: a long name is set smaller on its one line, never squeezed, and never smaller than `lead`. */
const NAME_SIZES = { headline: ['headline', 'title', 'lead'], title: ['title', 'lead'] } as const

export function Travel({ data }: StoryProps) {
  return data.travel && <View travel={data.travel} />
}

function View({ travel }: { travel: TravelInsight }) {
  const list = places(travel)
  const extra = more(travel)
  const place = layout(list.length)
  const end = BLIND + EACH * list.length + HOLD
  const first = end + 0.3
  const story = useStoryTimeline({ settle: first + LEG * (list.length - 1) + 0.7, dependencies: [list.length] }, (tl, at) => {
    const { duration, ease } = at.motion
    // The blind drops in on the first destination and rolls up through the rest.
    at.drop('.travel-blind', BLIND)
    for (let step = 1; step < list.length; step++) {
      tl.to('.travel-strip', { yPercent: (-100 * step) / list.length, duration: 0.5, ease: ease.roll }, BLIND + EACH * step)
    }
    // It shrinks up into the first row's place as the list takes over.
    tl.to('.travel-blind', { y: -at.cqb(BLIND_TOP - place.top), scaleY: 0.2, duration: 0.45, ease: ease.roll }, end)
    tl.to('.travel-blind', { autoAlpha: 0, duration: duration.quick, ease: 'none' }, end + 0.3)
    at.land('.travel-header [data-fit-line]', end + 0.15)
    at.kick(end + 0.15)

    at.select('.travel-row').forEach((row, index) => {
      const start = first + LEG * index
      at.drop(row, start)
      at.stretch(row.querySelectorAll('[data-fit-line]'), start)
      at.pop(row.querySelectorAll('.travel-stop'), start)
    })
    if (list.length > 1) tl.fromTo('.travel-route', { scaleY: 0 }, { scaleY: 1, duration: LEG * (list.length - 1), ease: 'none' }, first + 0.1)
    if (extra) at.fadeUp('.travel-more', first + LEG * list.length)
  })

  return (
    <Story story={story} livery="sweep" teaser={TEASER}>
      <At y={place.header} className="travel-header">
        <FittedBlock lines={header(travel)} />
      </At>
      <At y={BLIND_TOP} h={22} className="travel-blind">
        <Placard className="travel-window">
          <div className="travel-strip">
            {list.map((stop, index) => (
              <div key={index} className="travel-destination">
                <NameBlock text={stop.name} sizes={NAME_SIZES.headline} />
              </div>
            ))}
          </div>
        </Placard>
      </At>
      <At y={place.top} x={14} className="travel-rows">
        <div className="travel-list" data-size={place.size} style={{ '--travel-row': `${place.row}cqb`, '--travel-legs': list.length - 1 } as CSSProperties}>
          {list.length > 1 && <span className="travel-route" />}
          <ol>
            {list.map((stop, index) => (
              <li key={index} className="travel-row">
                <span className="travel-stop" />
                <div className="travel-name">
                  <NameBlock text={stop.name} sizes={NAME_SIZES[place.size]} />
                </div>
                <div className="travel-facts" data-stacked={stop.stacked || undefined}>
                  <div className="travel-where">
                    {stop.country && <Tag>{stop.country}</Tag>}
                    <Tag>{stop.date}</Tag>
                  </div>
                  <p className="travel-spent">{`${stop.count} · ${stop.amount}`}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        {extra && <Tag className="travel-more">{extra}</Tag>}
      </At>
    </Story>
  )
}
