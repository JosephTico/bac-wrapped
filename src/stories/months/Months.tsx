import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { At, ExpandFace, ExpandMark, ExpandNode, FittedBlock, RankList, Sticker, Story, Teaser, TouchLabel, useExpandNode, useStoryTimeline } from '../kit'
import { Marquee } from '../kit/Marquee'
import type { StoryProps } from '../types'
import { HEADING, purchasesLabel, rows, teaser, type MonthRow } from './copy'
import { BAR_FLOOR, BAR_PAD, GAP, HEADING_TOP, LIST_END, LIST_HEIGHT, LIST_TOP, MAX_REST, ROW_VARS, TRACK, barLength, eraFits, place, type Placement } from './layout'
import './months.css'

/** The rows follow the heading; the peak takes its colour and the impact once they are in. */
const LIST = 2.9
const PEAK = 4.7

export function Months({ data }: StoryProps) {
  const list = rows(data)
  // A month is a node that expands: it opens into its biggest purchases over the list, and the other months give way.
  const node = useExpandNode<string>()
  const opened = node.open !== null
  const shown = list.find((row) => row.month === node.shown)
  const [root, placements] = usePlacements(list)
  // One touch label for the list: it hangs under the last month that opens, on the ground the list leaves above y 86.
  const hintRow = list.findLastIndex((row) => row.hasPurchases)
  const story = useStoryTimeline({ settle: 5.3, waiting: opened }, (tl, at) => {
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
    at.touch(PEAK + 0.9)
  })

  return (
    <Story story={story} livery="rail" className="months">
      {/* The story has controls, so its visual layer is exposed: the teaser is already in the text alternative. */}
      <div aria-hidden="true">
        <Teaser>{teaser(data)}</Teaser>
      </div>
      <At y={HEADING_TOP} to={LIST_END} className="months-heading">
        <FittedBlock lines={[HEADING]} />
      </At>
      <At y={LIST_TOP} h={LIST_HEIGHT} to={LIST_END}>
        <ol
          ref={root}
          className={opened ? 'months-list months-away' : 'months-list'}
          // While a month is open the others are out of reach, under its panel.
          inert={opened}
          style={
            {
              ...ROW_VARS,
              '--months-count': list.length,
              '--months-talls': placements.filter((placement) => placement.tall).length,
              '--months-height': `${LIST_HEIGHT}cqb`,
              '--months-max': `${MAX_REST}cqb`,
            } as CSSProperties
          }
        >
          {list.map((row, index) => (
            <Row
              key={row.month}
              row={row}
              // Before the first measure: nothing inside a bar, so nothing can overflow one.
              placement={placements[index] ?? { era: 'out', lines: [row.era], pin: row.sticker ? 'out' : null, stack: false, tall: false, cut: false }}
              open={node.open === row.month}
              onToggle={(element) => node.toggle(row.month, element)}
              hint={index === hintRow}
            />
          ))}
        </ol>
        {shown && (
          <ExpandNode state={node} label={shown.name} head={<ExpandFace name={shown.name.toLocaleUpperCase('es')} amount={shown.amount} facts={shown.count} />}>
            <RankList label={purchasesLabel(shown)} rows={shown.purchases} />
          </ExpandNode>
        )}
      </At>
    </Story>
  )
}

function Row({ row, placement, open, hint, onToggle }: { row: MonthRow; placement: Placement; open: boolean; hint: boolean; onToggle(element: HTMLElement): void }) {
  // One span per line of the era, as it was measured.
  const era = (
    <span className="months-era">
      {placement.lines.map((line, index) => (
        <Marquee key={index} className="months-line">
          {index > 0 && ' '}
          {line}
        </Marquee>
      ))}
    </span>
  )
  return (
    <li
      className="months-row"
      data-share={row.share}
      data-peak={row.peak || undefined}
      data-era={placement.era}
      data-pin={placement.pin ?? undefined}
      data-stack={placement.stack || undefined}
      data-tall={placement.tall || undefined}
      style={{ '--share': row.share } as CSSProperties}
    >
      {row.hasPurchases && (
        <button type="button" className="months-toggle" aria-expanded={open} aria-label={`${row.name}: ${row.era}`} onClick={(event) => onToggle(event.currentTarget)}>
          {hint && <TouchLabel story="months" gesture="open" />}
        </button>
      )}
      <span className="months-mon" aria-hidden="true">
        {row.short}
        {/* The mark that says the month opens. */}
        {row.hasPurchases && <ExpandMark />}
      </span>
      <div className="months-track">
        {row.hasPurchases && (
          <div className="months-bar">
            <div className="months-head" aria-hidden="true">
              {era}
              {row.sticker && (
                <span className="months-pin">
                  <Sticker size="note" tone="ground">
                    {row.sticker}
                  </Sticker>
                </span>
              )}
            </div>
          </div>
        )}
        <div className="months-aside" aria-hidden="true">
          {era}
          {row.sticker && (
            <span className="months-pin">
              <Sticker size="note">{row.sticker}</Sticker>
            </span>
          )}
        </div>
        {/* Each word and a space, measured to break the era where its two lines are most even. */}
        <span className="months-ruler months-label" data-ruler="era" aria-hidden="true">
          {[...row.era.split(' '), ' '].map((word, index) => (
            <span key={index}>{word}</span>
          ))}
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
  const signature = list.map((row) => `${row.era}|${row.sticker}|${row.share}|${row.hasPurchases}`).join('\n')

  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    // Computed widths, not client rects: the row may be mid-animation.
    const width = (ruler: Element) => parseFloat(getComputedStyle(ruler).width)
    const measure = () => {
      const track = element.querySelector<HTMLElement>('.months-track')?.clientWidth ?? 0
      if (track === 0) return
      const cqi = track / TRACK
      const next = Array.from(element.children, (row): Placement => {
        const ruler = Array.from(row.querySelector('[data-ruler="era"]')?.children ?? [])
        const words = ruler.slice(0, -1).map((word) => word.textContent ?? '')
        // A month without purchases has no bar: its line starts where a bar would.
        if (!row.querySelector('.months-bar')) return { era: 'out', lines: [words.join(' ')], pin: null, stack: false, tall: false, cut: false }
        const widths = ruler.map(width)
        const pin = row.querySelector('[data-ruler="sticker"]')
        return place({
          bar: barLength(Number((row as HTMLElement).dataset.share), track, BAR_FLOOR * cqi),
          era: eraFits(words, widths.slice(0, -1), widths.at(-1) ?? 0),
          sticker: pin ? width(pin) : null,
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
