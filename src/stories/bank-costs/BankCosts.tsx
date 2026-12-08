import { formatColones } from '../../format'
import type { BankCostsInsight, WrappedData } from '../../insights/types'
import { At, FittedBlock, Line, Sticker, Story, teaserText, useStoryTimeline } from '../kit'
import type { StoryProps } from '../types'
import { END, extra, layout, net, ROW, rows, TEASER, verdictLines } from './copy'
import './bank-costs.css'

/** The sum is ruled off, the words of the verdict land, and the amount lands last. */
const RULE_AT = 4.4
const WORDS_AT = 4.8
const AMOUNT_AT = 5.2
const AMOUNT_COUNT = 1.3

export function BankCosts({ data }: StoryProps) {
  return data.bankCosts ? <BankCostsStory data={data} costs={data.bankCosts} /> : null
}

function BankCostsStory({ data, costs }: { data: WrappedData; costs: BankCostsInsight }) {
  const list = rows(costs)
  const y = layout(list.length)
  const [first, second, amount] = verdictLines(costs)
  const total = Math.abs(net(costs))
  const extraLine = extra(costs)

  const story = useStoryTimeline({ settle: AMOUNT_AT + AMOUNT_COUNT + 0.8, dependencies: [list.length] }, (tl, at) => {
    const { ease, duration } = at.motion
    const stickers = at.select('.costs-amount')
    at.select('.costs-row').forEach((row, index) => {
      const time = at.reveal + index * 0.4
      at.drop(row, time)
      at.pop(stickers[index], time + 0.15)
      // Supporting figures: they count without the impact, which is kept for the verdict.
      at.count(stickers[index], time + 0.15, { to: list[index].amount, format: formatColones, duration: 0.6, impact: false })
    })
    // The costs lean toward what the bank paid, and the sum is ruled off.
    const earned = at.select('.costs-earned')
    const charged = at.select('.costs-cost')
    if (earned.length > 0 && charged.length > 0) {
      tl.to(charged, { y: at.cqb(1.6), duration: 0.16, ease: 'power2.out', yoyo: true, repeat: 1 }, RULE_AT)
      tl.to(earned, { scale: 1.08, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1 }, RULE_AT + 0.12)
    }
    tl.fromTo('.costs-rule', { scaleX: 0 }, { scaleX: 1, duration: duration.beat, ease: ease.smoothOut }, RULE_AT)

    const lines = at.select('.costs-verdict [data-fit-line]')
    at.land(lines.slice(0, -1), WORDS_AT)
    // The amount is what the story is for: it counts from zero and lands with the impact.
    const figure = lines.at(-1)
    if (figure) {
      at.show(figure, AMOUNT_AT)
      const landed = at.count(figure, AMOUNT_AT, { to: total, format: (value) => `${formatColones(value)}.`, duration: AMOUNT_COUNT })
      at.fadeUp('.costs-extra', landed + 0.4)
    }
  })

  return (
    <Story story={story} livery="arc" teaser={teaserText(data, 'bank-costs', TEASER)} className="costs">
      {list.map((row, index) => (
        <At key={row.id} y={y.rows + index * ROW} h={ROW} to={END} className="costs-row">
          <Line className="costs-label">{row.label}</Line>
          <Sticker size="title" tone={row.kind === 'earned' ? 'accent' : 'ink-on-board'} className={`costs-amount costs-${row.kind}`}>
            {formatColones(row.amount)}
          </Sticker>
        </At>
      ))}
      <At y={y.rule} to={END} className="costs-rule" />
      <At y={y.verdict} to={END} className="costs-verdict">
        <FittedBlock lines={[first, second, `${amount}.`]} />
      </At>
      {extraLine && (
        <At y={y.extra} to={END} className="costs-extra">
          <Line size="body">{extraLine}</Line>
        </At>
      )}
    </Story>
  )
}
