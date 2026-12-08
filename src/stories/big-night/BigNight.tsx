import type { CSSProperties } from 'react'
import { formatColones } from '../../format'
import { At, FittedBlock, Line, Sticker, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import { NameBlock } from '../kit'
import type { StoryProps } from '../types'
import { basis, beats, CLAIM, LAYOUT, rowHeight, rows, single, tag, TEASER, versus } from './copy'
import { StopName } from './StopName'
import './big-night.css'

export function BigNight({ data }: StoryProps) {
  const night = data.bigNight
  const list = night ? rows(night) : []
  const total = night?.spentCrc ?? 0
  const beat = beats(Math.max(1, list.length))
  const story = useStoryTimeline({ settle: beat.settle }, (tl, at) => {
    const { ease } = at.motion
    // The claim is the question: how much, and where. The figure waits at zero.
    at.land('.night-claim [data-fit-line]', at.reveal)
    at.show('.night-figure', at.reveal)
    const figure = at.select('.night-figure [data-fit-line]')[0]
    if (!figure) return
    tl.call(() => void (figure.textContent = formatColones(0)), [], 0)
    const leg = { format: formatColones, buildUp: false, impact: false }
    /** The last stretch: 96% of what is left, a crawl, a hold one step short, the landing. */
    const run = (from: number, time: number, seconds: number, crawl: number) => {
      const left = total - from
      at.count(figure, time, { ...leg, from, to: from + left * 0.96, duration: seconds })
      at.count(figure, time + seconds, { ...leg, from: from + left * 0.96, to: from + left * 0.992, duration: crawl, ease: 'none' })
      at.count(figure, beat.landed - 0.02, { ...leg, from: from + left * 0.992, to: total, duration: 0.02 })
      at.impact('.night-figure', beat.landed, 2)
    }

    if (list.length === 1) {
      // One stop: nothing to add up, so the figure takes the whole build-up alone.
      run(0, beat.stops[0], 1.8, 0.4)
      at.show('.night-single', beat.name)
      at.stretch('.night-single [data-fit-line]', beat.name)
      at.impact('.night-single', beat.name + 0.4, 0.5)
    } else {
      // The figure is the sum of the stops, and the stops arriving are its run.
      const last = list.length - 1
      tl.fromTo('.night-line', { scaleY: 0 }, { scaleY: 1, duration: beat.stops[last] - beat.stops[0], ease: 'none' }, beat.stops[0])
      let sum = 0
      at.select('.night-row').forEach((row, index) => {
        const time = beat.stops[index]
        at.pop(row.querySelector('.night-dot'), time)
        tl.fromTo(row.querySelector('.night-name'), { autoAlpha: 0, x: at.cqi(6) }, { autoAlpha: 1, x: 0, duration: 0.4, ease: ease.smoothOut }, time)
        at.pop(row.querySelector('.kit-sticker'), time + 0.1)
        if (index === last) run(sum, time, 0.7, 0.5)
        else at.count(figure, time, { ...leg, from: sum, to: sum + list[index].crc, duration: 0.5 })
        sum += list[index].crc
      })
    }

    at.fadeUp('.night-tag', beat.tag)
    at.fadeUp('.night-basis', beat.basis)
    at.pop('.night-times', beat.times)
    at.kick(beat.times)
    at.fadeUp('.night-versus-line', beat.line)
  })
  if (!night) return null
  const alone = single(night)
  const usual = versus(night)

  return (
    <Story story={story} livery="arc" teaser={teaserText(data, 'big-night', TEASER)}>
      <At {...LAYOUT.claim} className="night-claim">
        <FittedBlock lines={CLAIM} />
      </At>
      <At {...LAYOUT.figure} className="night-figure">
        <FittedBlock lines={[formatColones(total)]} size="figure" />
      </At>
      <At {...LAYOUT.tag} className="night-tag">
        <Tag>{tag(night)}</Tag>
      </At>
      <At {...LAYOUT.basis} className="night-basis">
        <Line size="body">{basis(night)}</Line>
      </At>
      {alone ? (
        <At {...LAYOUT.single} className="night-single">
          <NameBlock text={alone} sizes={['headline', 'title', 'lead']} />
        </At>
      ) : (
        <At {...LAYOUT.stops}>
          <div className="night-stops" data-tight={list.length >= 5 || undefined} style={{ '--row-h': rowHeight(list.length) } as CSSProperties}>
            <span className="night-line" />
            {list.map((row, index) => (
              <div key={index} className="night-row">
                <span className="night-dot" />
                <StopName text={row.name} />
                <Sticker tone="accent" size={list.length >= 5 ? 'note' : 'body'}>
                  {formatColones(row.crc)}
                </Sticker>
              </div>
            ))}
          </div>
        </At>
      )}
      <At {...LAYOUT.versus} className="night-versus">
        {usual.times && <span className="night-times">{usual.times}</span>}
        <Line className="night-versus-line">{usual.line}</Line>
      </At>
    </Story>
  )
}
