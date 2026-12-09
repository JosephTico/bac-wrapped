/**
 * One of the product's own stories, drawn small with the sample year. Loaded
 * after the page is up: this module brings the stories with it.
 */

import { useMemo } from 'react'
import { sampleWrapped } from '../../sample/wrapped'
import { StorySlotContext, type StoryActions, type StoryDefinition, type StorySlotState } from '../../stories/types'
import './faces.css'

const noop = () => {}
/** A preview goes nowhere: the stories' own buttons are out of reach, and ask for nothing. */
const ACTIONS: StoryActions = { share: noop, goTo: noop, startOver: noop, close: noop }

interface StoryFaceProps {
  story: StoryDefinition
  /** The palette it is shown in, when not its own: the player gives two neighbours of one colour different ones. */
  theme?: string
  /** How much faster than written it plays. A story is paced to be read at full size, one at a time. */
  rate: number
  /** The story shown: it plays. Otherwise it waits at its start. */
  active: boolean
  playing: boolean
  /** Its settled picture, with no motion. */
  still: boolean
  /** Changes each time the story becomes the one shown. */
  epoch: number
  /** The composition is final. */
  onSettled?: () => void
}

/**
 * One story in a box of its parent's size. The story is laid out at a phone's
 * size, where its type scale is meant to be read, and scaled down as a whole
 * (`--face-scale`, set by the parent).
 */
export function StoryFace({ story, theme, rate, active, playing, still, epoch, onSettled = noop }: StoryFaceProps) {
  const slot = useMemo<StorySlotState>(
    () => ({
      active,
      playing: active && playing,
      reducedMotion: still,
      epoch,
      setWaiting: noop,
      hold: noop,
      setSettled: active ? onSettled : noop,
      setStepHandler: noop,
      actions: ACTIONS,
      reel: { rate },
    }),
    [active, playing, still, epoch, onSettled, rate],
  )
  const { Component } = story
  return (
    <div className="intro-face" data-theme={theme ?? story.theme} data-active={active || undefined}>
      <div className="intro-face-story">
        <StorySlotContext value={slot}>
          <Component data={sampleWrapped} />
        </StorySlotContext>
      </div>
    </div>
  )
}
