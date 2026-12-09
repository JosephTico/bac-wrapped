import gsap from 'gsap'
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { At, kickLivery, Placard, Story, Teaser, TouchLabel, useStoryTimeline } from '../kit'
import { Marquee } from '../kit/Marquee'
import { NameBlock } from '../kit'
import { useVisitState } from '../kit'
import { oneWay } from '../kit/visit'
import { cue } from '../../sound'
import { StorySlotContext, type StoryProps } from '../types'
import { answerOf, BLOCK, remember, REVEAL, RIGHT, solution, TEASER, WAIT_AT, WRONG } from './copy'
import './quiz.css'

/** Seconds from the answer to the verdict landing: the lift, then the three turns. As in `quiz.css`. */
const VERDICT_AFTER = 1.3

/**
 * The quiz is settled only once it has an answer and its verdict, so the
 * share bar stays away while the question is open. The timeline reports
 * itself settled when the options are down; this holds that report back
 * until `release` is called.
 */
export function Quiz({ data }: StoryProps) {
  const slot = useContext(StorySlotContext)
  const latest = useRef(slot)
  useLayoutEffect(() => {
    latest.current = slot
  })
  const gate = useRef({ open: answerOf(data) !== null })
  const gated = useMemo(() => slot && { ...slot, setSettled: () => gate.current.open && slot.setSettled() }, [slot])
  const release = useCallback(() => {
    gate.current.open = true
    // The answer may land after the story was left: the share bar belongs to the story on screen.
    if (latest.current?.active) latest.current.setSettled()
  }, [])

  return (
    <StorySlotContext value={gated}>
      <QuizStory data={data} onVerdict={release} />
    </StorySlotContext>
  )
}

function QuizStory({ data, onVerdict }: StoryProps & { onVerdict(): void }) {
  const { quiz } = data
  const [answer, setAnswer] = useState(() => answerOf(data))
  // The one option `Tab` lands on; the arrows move it.
  const [cursor, setCursor] = useState(answer ?? 0)
  // The clock stops once the options are down, and only while there is no answer: an answer is final, so it starts the clock again.
  const [asking, setAsking] = useVisitState(false)
  const story = useStoryTimeline({ settle: WAIT_AT, waiting: asking && answer === null }, (tl, at) => {
    at.fadeUp('.quiz-question', at.reveal)
    at.drop('.quiz-option', 3, { stagger: 0.15 })
    at.kick(3.3)
    at.show('.quiz-verdict', 3.3)
    tl.call(() => setAsking(true), [], WAIT_AT)
    at.touch(WAIT_AT)
  })
  if (!quiz) return null
  const correct = quiz.correctIndex
  const right = answer === correct

  const choose = story.contextSafe((index: number) => {
    if (answer !== null) return
    remember(data, index)
    setAnswer(index)
    setCursor(index)
    // The verdict is heard as it lands, after the answer's own cue. Sound is not motion: reduced motion keeps it, a beat after the press.
    gsap.delayedCall(story.reducedMotion ? 0.3 : VERDICT_AFTER, cue, [index === correct ? 'right' : 'wrong'])
    if (story.reducedMotion) return onVerdict()
    // A right answer: the livery kicks as the verdict lands.
    if (index === correct) gsap.delayedCall(VERDICT_AFTER, kickLivery, [story.scope.current])
    gsap.delayedCall(REVEAL, onVerdict)
  })

  // Up and down move between the options; left and right stay with the player.
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const options = Array.from(event.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])
    const next = options.indexOf(event.currentTarget) + (event.key === 'ArrowDown' ? 1 : -1)
    options[(next + options.length) % options.length]?.focus()
  }

  return (
    <Story story={story} livery="chevron">
      <div aria-hidden="true">
        <Teaser>{TEASER}</Teaser>
      </div>
      <At y={BLOCK.top} h={BLOCK.height} className="quiz-block">
        <p className="quiz-question" aria-hidden="true">
          {quiz.question}
        </p>
        <div className="quiz-options" role="radiogroup" aria-label={quiz.question} data-answered={answer !== null || undefined} {...oneWay}>
          {quiz.options.map((option, index) => (
            <div key={index} className="quiz-option" data-chosen={answer === index || undefined}>
              <div className="quiz-card" aria-hidden="true">
                <div className="quiz-shadow" />
                <div className="quiz-lift">
                  <div className="quiz-flip" style={{ '--i': index } as CSSProperties}>
                    <div className="quiz-face">
                      <Placard holes className="quiz-front">
                        <div className="quiz-label">
                          <NameBlock text={option.label.toLocaleUpperCase('es')} sizes={['headline', 'title', 'lead']} />
                        </div>
                        {/* An empty radio: one of these gets picked. The check or the cross takes its place on the back. */}
                        <svg className="quiz-mark quiz-ring" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="9" />
                          <circle className="quiz-ring-dot" cx="12" cy="12" r="4.5" />
                        </svg>
                      </Placard>
                    </div>
                    <div className="quiz-face quiz-face-back">
                      <Placard holes tone={index === correct ? 'fluor' : undefined} className={index === correct ? 'quiz-back' : 'quiz-back quiz-back-other'}>
                        <div className="quiz-back-text">
                          <span className="quiz-detail">{option.detail}</span>
                          <Marquee className="quiz-back-label">{option.label}</Marquee>
                        </div>
                        {index === correct ? (
                          <svg className="quiz-mark" viewBox="0 0 24 24">
                            <path d="M4.5 12.5l5 5 10-11" />
                          </svg>
                        ) : (
                          index === answer && (
                            <svg className="quiz-mark" viewBox="0 0 24 24">
                              <path d="M6 6l12 12M18 6L6 18" />
                            </svg>
                          )
                        )}
                      </Placard>
                    </div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="radio"
                className="quiz-button"
                tabIndex={index === cursor ? 0 : -1}
                aria-checked={answer === index}
                aria-disabled={answer !== null || undefined}
                aria-label={option.label}
                onClick={() => choose(index)}
                onFocus={() => setCursor(index)}
                onKeyDown={onKeyDown}
              >
                {/* One touch label for the three: it hangs under the last option. */}
                {index === quiz.options.length - 1 && <TouchLabel story="quiz" gesture="choose" />}
              </button>
            </div>
          ))}
        </div>
        <div className="quiz-verdict" aria-hidden="true">
          {answer !== null && (
            <div className="quiz-verdict-board" data-right={right || undefined}>
              <span className="quiz-verdict-word">{right ? RIGHT : WRONG}</span>
            </div>
          )}
        </div>
      </At>
      <p className="visually-hidden" aria-live="polite">
        {answer !== null && `${right ? RIGHT : WRONG} ${solution(data)}`}
      </p>
    </Story>
  )
}
