import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { At, FittedBlock, Line, Sticker, Story, Tag, Teaser, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { HEADING, rows, teaser, type MonthRow } from './copy'
import { BAR_FLOOR, BAR_PAD, GAP, HEADING_TOP, LIST_END, LIST_HEIGHT, LIST_TOP, OPEN, TRACK, barLength, place, sizes, type Placement } from './layout'
import './months.css'

/** Before the first measure: nothing inside a bar, so nothing can overflow one. */
const UNPLACED: Placement = { era: 'out', sticker: 'out' }
/** The rows follow the heading; the peak takes its colour and the impact once they are in. */
const LIST = 2.9
const PEAK = 4.7

export function Months({ data }: StoryProps) {
  const list = rows(data)
  const [open, setOpen] = useState<string | null>(null)
  const [root, placements] = usePlacements(list)
  const story = useStoryTimeline({ settle: 5.3, waiting: open !== null }, (tl, at) => {
    const { duration, ease, stagger } = at.motion
    at.land('.months-heading [data-fit-line]', at.reveal)
    at.select('.months-row').forEach((row, index) => {
      const start = LIST + index * stagger.row
      at.fadeUp(row.querySelectorAll('.months-mon'), start)
      // The bar grows from its start edge; its era waits for it to stop.
      const bar = row.querySelector('.months-bar')
      if (bar) tl.fromTo(bar, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: duration.beat, ease: ease.smoothOut }, start)
      tl.fromTo(row.querySelectorAll('.months-era'), { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.quick, ease: 'none' }, start + duration.beat)
    })
    // With more than twelve months the peak may be off the list; a single month is peak and quietest at once.
    const peak = at.select('.months-row[data-peak]')[0]
    if (peak) {
      tl.fromTo(peak.querySelectorAll('.months-bar'), { '--peak': 0 }, { '--peak': 1, duration: duration.quick, ease: 'none' }, PEAK)
      at.impact(peak.querySelectorAll('.months-track'), PEAK)
      at.pop(peak.querySelectorAll('.months-pin'), PEAK)
    }
    const quietest = at.select('.months-row:not([data-peak]) .months-pin')
    if (quietest.length > 0) at.pop(quietest, PEAK + 0.3)
  })
  const { rest, squeezed } = sizes(list.length)

  return (
    <Story story={story} livery="rail" className="months">
      {/* The story has controls, so its visual layer is exposed: the teaser is already in the text alternative. */}
      <div aria-hidden="true">
        <Teaser>{teaserText(data, 'months', teaser(data))}</Teaser>
      </div>
      <At y={HEADING_TOP} to={LIST_END} className="months-heading">
        <FittedBlock lines={[HEADING]} />
      </At>
      <At y={LIST_TOP} h={LIST_HEIGHT} to={LIST_END}>
        <ol
          ref={root}
          className="months-list"
          data-open={open !== null || undefined}
          style={{ '--months-rest': `${rest}cqb`, '--months-squeezed': `${squeezed}cqb`, '--months-open': `${OPEN}cqb` } as CSSProperties}
        >
          {list.map((row, index) => (
            <Row
              key={row.month}
              row={row}
              placement={placements[index] ?? UNPLACED}
              open={open === row.month}
              onToggle={() => setOpen((old) => (old === row.month ? null : row.month))}
            />
          ))}
        </ol>
      </At>
    </Story>
  )
}

function Row({ row, placement, open, onToggle }: { row: MonthRow; placement: Placement; open: boolean; onToggle(): void }) {
  const detail = useId()
  return (
    <li
      className="months-row"
      data-share={row.share}
      data-open={open || undefined}
      data-peak={row.peak || undefined}
      data-plain={row.plain || undefined}
      data-era={placement.era}
      data-sticker={placement.sticker ?? undefined}
      style={{ '--share': row.share } as CSSProperties}
    >
      {row.hasPurchases && <button type="button" className="months-toggle" aria-expanded={open} aria-controls={detail} aria-label={`${row.name}: ${row.era}`} onClick={onToggle} />}
      <span className="months-mon" aria-hidden="true">
        {row.short}
      </span>
      <div className="months-track">
        {row.hasPurchases && (
          <div className="months-bar">
            <div className="months-head" aria-hidden="true">
              <span className="months-era">{row.era}</span>
              {row.sticker && (
                <span className="months-pin">
                  <Sticker size="note" tone="ground">
                    {row.sticker}
                  </Sticker>
                </span>
              )}
            </div>
            <div className="months-detail" id={detail}>
              <p className="months-amount">{row.amount}</p>
              <div className="months-facts">
                <Tag>{row.count}</Tag>
                {row.category && (
                  <Sticker size="note" tone="ground">
                    {row.category}
                  </Sticker>
                )}
              </div>
              {row.merchant && <Line size="body">{row.merchant}</Line>}
            </div>
          </div>
        )}
        <div className="months-aside" aria-hidden="true">
          <span className="months-era">{row.era}</span>
          {row.sticker && (
            <span className="months-pin">
              <Sticker size="note">{row.sticker}</Sticker>
            </span>
          )}
        </div>
        <span className="months-ruler months-label" data-ruler="era" aria-hidden="true">
          {row.era}
        </span>
        {row.sticker && (
          <span className="months-ruler" data-ruler="sticker" aria-hidden="true">
            <Sticker size="note">{row.sticker}</Sticker>
          </span>
        )}
      </div>
    </li>
  )
}

/**
 * Measures each row's era and sticker against its bar and decides where they
 * go. Re-measures when the frame resizes and when the fonts arrive.
 */
function usePlacements(list: MonthRow[]): [RefObject<HTMLOListElement | null>, Placement[]] {
  const root = useRef<HTMLOListElement>(null)
  const [placements, setPlacements] = useState<Placement[]>([])
  const signature = list.map((row) => `${row.era}|${row.sticker}|${row.share}`).join('\n')

  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    const measure = () => {
      const track = element.querySelector<HTMLElement>('.months-track')?.clientWidth ?? 0
      if (track === 0) return
      const cqi = track / TRACK
      const next = Array.from(element.children, (row): Placement => {
        // Computed widths, not client rects: the row may be mid-animation.
        const [era, pin] = ['era', 'sticker'].map((name) => {
          const ruler = row.querySelector(`[data-ruler="${name}"]`)
          return ruler ? parseFloat(getComputedStyle(ruler).width) : null
        })
        return place({
          bar: barLength(Number((row as HTMLElement).dataset.share), track, BAR_FLOOR * cqi),
          era: era ?? 0,
          sticker: pin,
          track,
          pad: BAR_PAD * cqi,
          gap: GAP * cqi,
        })
      })
      setPlacements((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    document.fonts.addEventListener('loadingdone', measure)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
    }
  }, [signature])

  return [root, placements]
}
