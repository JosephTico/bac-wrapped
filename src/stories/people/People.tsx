import type { CSSProperties } from 'react'
import { formatColones } from '../../format'
import type { PeopleInsight, WrappedData } from '../../insights/types'
import { At, FittedBlock, Placard, Sticker, Story, Tag, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { blindNames, COLLECTION_WORDS, collectionTag, layout, MEMO_LENGTH, memos, nameLines, runners, SENDERS_LINE, sinpeCount, teaser, transfers } from './copy'
import './people.css'

/** Seconds per name at the start and at the end of the blind, before scaling to fill the run. */
const PACE = [0.12, 0.6] as const

/** When each beat falls, for the boards this data has. */
function schedule(people: PeopleInsight) {
  const senders = people.senders.length > 0
  const blind = people.senders.length >= 3
  // Without a blind the name simply lands, and everything after comes 1.4 s earlier.
  const early = blind ? 0 : 1.4
  const name = 5.8 - early
  const amount = 6.4 - early
  const amountLanded = amount + 1.6
  const rows = 8.7 - early
  const board = senders ? 9.8 - early : 2.6
  const { collection } = people
  // Steps start 0.4 s apart and tighten to 0.12 s; the run lasts 2 s at most and the last step is held back.
  const steps = collection ? collection.count : 0
  const gaps = Array.from({ length: Math.max(0, steps - 1) }, (_, index) => Math.max(0.12, 0.4 * 0.8 ** index))
  const run = gaps.reduce((sum, gap) => sum + gap, 0)
  const squeeze = run > 2 ? 2 / run : 1
  const first = board + 0.6
  let time = first
  const stepAt = gaps.map((gap) => (time += gap * squeeze) - gap * squeeze)
  const landed = (steps > 1 ? time : first) + 0.5
  return { blind, name, amount, amountLanded, rows, board, stepAt, landed, settle: collection ? landed + 0.7 : rows + 0.7 }
}

export function People({ data }: StoryProps) {
  return data.people ? <PeopleStory data={data} people={data.people} /> : null
}

function PeopleStory({ data, people }: { data: WrappedData; people: PeopleInsight }) {
  const place = layout(people)
  const times = schedule(people)
  const [top] = people.senders
  const { collection } = people
  const passing = blindNames(people)
  // The window starts empty; the top sender is the last cell of the strip.
  const cells = top ? ['', ...passing, top.name] : []
  const stickers = collection ? memos(collection) : []

  const story = useStoryTimeline({ settle: times.settle, dependencies: [cells.length, collection?.count, stickers.length] }, (tl, at) => {
    const { ease, duration, stagger } = at.motion
    const punch = (target: Element | undefined, time: number) => {
      if (!target) return
      tl.fromTo(target, { scale: 1 }, { scale: 1.07, duration: 0.09, ease: 'power2.out' }, time)
      tl.to(target, { scale: 1, duration: 0.5, ease: ease.detent }, time + 0.09)
    }

    const board = at.select('.people-senders')[0]
    const strip = at.select('.people-strip')[0]
    if (top && board && strip) {
      at.drop(board, at.reveal)
      const last = cells.length - 1
      if (times.blind) {
        // The other senders pass through the window, slower and slower; number 2 is the last and hangs half out.
        const steps = last - 1
        const raw = Array.from({ length: steps }, (_, step) => PACE[0] + ((PACE[1] - PACE[0]) * step) / Math.max(1, steps - 1))
        const scale = 2.3 / raw.reduce((sum, seconds) => sum + seconds, 0)
        let time = 3
        let sharp = 3
        raw.forEach((seconds, step) => {
          const length = seconds * scale
          tl.fromTo(strip, { yPercent: -100 * step }, { yPercent: -100 * (step + 1), duration: length, ease: step === steps - 1 ? 'power2.out' : 'none', immediateRender: step === 0 }, time)
          time += length
          if (seconds < 0.3) sharp = time
        })
        tl.set(strip, { filter: 'url(#people-roll-blur)' }, 3)
        tl.set(strip, { filter: 'none' }, sharp)
        tl.to(strip, { yPercent: -100 * (last - 0.5), duration: 0.3, ease: 'power2.out' }, time)
        tl.to(strip, { yPercent: -100 * last, duration: 0.5, ease: ease.detent }, times.name - 0.25)
      } else {
        // No blind: the slot stays empty, then the name stretches in.
        tl.set(strip, { yPercent: -100 * last }, 0)
        const lines = strip.querySelectorAll('.people-cell:last-child [data-fit-line]')
        tl.fromTo(lines, { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.quick, ease: 'none' }, times.name - 0.4)
        at.stretch(lines, times.name - 0.4)
      }
      // The full impact is kept for the last board: with a collection to come, the frame holds still.
      if (collection) {
        punch(board, times.name)
        at.kick(times.name)
      } else {
        at.impact(board, times.name, 1.6)
      }
      const amount = at.select('.people-amount')[0]
      if (amount) {
        at.show(amount, times.amount)
        at.count(amount, times.amount, { to: top.total.totalCrc, format: formatColones, duration: 1.6, impact: false })
        punch(amount, times.amountLanded)
      }
      at.fadeUp('.people-transfers', times.amountLanded + 0.2)
      tl.fromTo('.people-rule', { scaleX: 0 }, { scaleX: 1, duration: duration.fast, ease: ease.smoothOut }, times.rows - 0.1)
      at.drop('.people-runner', times.rows, { stagger: stagger.row })
    }

    const day = at.select('.people-collection')[0]
    if (collection && day) {
      at.drop(day, times.board)
      at.stretch('.people-collection .people-day [data-fit-line]', times.board)
      at.fadeUp('.people-date', times.board + 0.2)
      // The counter steps one SINPE at a time, the amount adding with it and a memo popping on each of the first four.
      const counter = at.select('.people-count')[0]
      const total = at.select('.people-total')[0]
      const pills = at.select('.people-memo')
      const write = (step: number) => {
        if (counter) counter.textContent = sinpeCount(step)
        if (total) total.textContent = formatColones(Math.round((collection.totalCrc * step) / collection.count))
      }
      tl.call(write, [0], 0)
      at.show('.people-foot', times.board + 0.3)
      for (let step = 1; step <= collection.count; step++) {
        const time = step === collection.count ? times.landed : times.stepAt[step - 1]
        tl.call(write, [step], time)
        // Going back over a step, when the player seeks, shows the one before it.
        tl.call(write, [step - 1], time - 0.001)
        if (pills[step - 1]) at.pop(pills[step - 1], time)
      }
      tl.call(write, [collection.count], times.landed + 0.001)
      at.impact(day, times.landed, 1.6)
    }
  })

  return (
    <Story story={story} livery="sweep" teaser={teaserText(data, 'people', teaser(people))} className="people">
      {top && place.senders && (
        <At y={place.senders.y} h={place.senders.h} className="people-senders">
          <Placard className="people-senders-board">
            <p className="people-line">{SENDERS_LINE}</p>
            <div className="people-window" style={{ '--slot': place.senders.slot } as CSSProperties}>
              <div className="people-strip">
                {cells.map((name, index) => (
                  <div key={index} className="people-cell">
                    {name && <FittedBlock lines={nameLines(name)} />}
                  </div>
                ))}
              </div>
            </div>
            <div className="people-figure">
              <span className="people-amount">{formatColones(top.total.totalCrc)}</span>
              <Tag className="people-transfers">{transfers(top)}</Tag>
            </div>
            <div className="people-runners">
              <div className="people-rule" />
              {runners(people, place.senders.runners).map((runner) => (
                <p key={runner.rank} className="people-runner">
                  <span className="people-rank">{runner.rank}</span>
                  <span className="people-runner-name">{runner.name}</span>
                  <span className="people-runner-amount">{runner.amount}</span>
                </p>
              ))}
            </div>
            <svg className="people-defs" aria-hidden="true">
              <filter id="people-roll-blur" x="-10%" y="-30%" width="120%" height="160%">
                <feGaussianBlur stdDeviation="0 3" />
              </filter>
            </svg>
          </Placard>
        </At>
      )}
      {collection && place.collection && (
        <At y={place.collection.y} h={place.collection.h} to={place.collection.to} className="people-collection">
          <Placard tone="sky" className="people-collection-board">
            <FittedBlock lines={[COLLECTION_WORDS]} className="people-day" />
            <Tag className="people-date">{collectionTag(collection)}</Tag>
            <div className="people-memos" style={{ '--memo-length': MEMO_LENGTH } as CSSProperties}>
              {stickers.map((memo, index) => (
                <Sticker key={index} tone="ink" size="note" className="people-memo">
                  {memo}
                </Sticker>
              ))}
            </div>
            <div className="people-foot">
              <span className="people-count">{sinpeCount(collection.count)}</span>
              <span className="people-total">{formatColones(collection.totalCrc)}</span>
            </div>
          </Placard>
        </At>
      )}
    </Story>
  )
}
