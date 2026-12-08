import gsap from 'gsap'
import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import { At, kickLivery, Placard, Story, Teaser, teaserText, useStoryTimeline } from '../kit'
import { NameBlock } from '../top-merchant/NameBlock'
import { useVisitState } from '../top-merchant/visit'
import type { StoryProps } from '../types'
import { answerOf, correction, remember, RIGHT, solution, TEASER, WAIT_AT, WRONG } from './copy'
import './quiz.css'

/** Seconds from the answer to the verdict landing: the lift, then the three turns. As in `quiz.css`. */
const VERDICT_AFTER = 1.3

export function Quiz({ data }: StoryProps) {
  const { quiz } = data
  const [answer, setAnswer] = useState(() => answerOf(data))
  // The one option `Tab` lands on; the arrows move it.
  const [cursor, setCursor] = useState(answer ?? 0)
  // The clock stops once the options are down, and only while there is no answer.
  const [asking, setAsking] = useVisitState(false)
  const story = useStoryTimeline({ settle: WAIT_AT, waiting: asking && answer === null }, (tl, at) => {
    at.fadeUp('.quiz-question', at.reveal)
    at.drop('.quiz-option', 3, { stagger: 0.15 })
    at.kick(3.3)
    at.show('.quiz-controls', 3)
    at.show('.quiz-verdict', 3.3)
    tl.call(() => setAsking(true), [], WAIT_AT)
  })
  if (!quiz) return null
  const correct = quiz.correctIndex
  const right = answer === correct

  const choose = story.contextSafe((index: number) => {
    if (answer !== null) return
    remember(data, index)
    setAnswer(index)
    setCursor(index)
    // A right answer: the livery kicks as the verdict lands.
    if (index === correct && !story.reducedMotion) gsap.delayedCall(VERDICT_AFTER, kickLivery, [story.scope.current])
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
      <div className="quiz-visual" data-answered={answer !== null || undefined} aria-hidden="true">
        <Teaser>{teaserText(data, 'quiz', TEASER)}</Teaser>
        <At y={16} h={16} className="quiz-question">
          <p>{quiz.question}</p>
        </At>
        {quiz.options.map((option, index) => (
          <At key={index} y={36 + index * 14} h={12} className="quiz-option">
            <div className="quiz-shadow" data-chosen={answer === index || undefined} />
            <div className="quiz-lift" data-chosen={answer === index || undefined}>
              <div className="quiz-flip" style={{ '--i': index } as CSSProperties}>
                <div className="quiz-face">
                  <Placard holes className="quiz-front">
                    <div className="quiz-label">
                      <NameBlock text={option.label} sizes={['headline', 'title', 'lead']} />
                    </div>
                  </Placard>
                </div>
                <div className="quiz-face quiz-face-back">
                  <Placard holes tone={index === correct ? 'fluor' : undefined} className={index === correct ? 'quiz-back' : 'quiz-back quiz-back-other'}>
                    <div className="quiz-back-text">
                      <span className="quiz-detail">{option.detail}</span>
                      <span className="quiz-back-label">{option.label}</span>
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
          </At>
        ))}
        <At y={78.5} className="quiz-verdict">
          {answer !== null && (
            <div className="quiz-verdict-board" data-right={right || undefined}>
              <span className="quiz-verdict-word">{right ? RIGHT : WRONG}</span>
              {!right && <span className="quiz-verdict-answer">{correction(quiz)}</span>}
            </div>
          )}
        </At>
      </div>

      <div className="quiz-controls" role="radiogroup" aria-label={quiz.question}>
        {quiz.options.map((option, index) => (
          <At key={index} y={36 + index * 14} h={12}>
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
            />
          </At>
        ))}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {answer !== null && `${right ? RIGHT : WRONG} ${solution(quiz)}`}
      </p>
    </Story>
  )
}
