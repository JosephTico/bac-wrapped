import { useContext, useEffect, useRef, useState, type RefObject } from 'react'
import { StorySlotContext } from '../types'
import { marqueeSequence, overflowOf, type MarqueeMode, type MarqueeStep } from './marquee-rules'

/** The attribute of the element whose clock runs the marquee lines inside it. */
export const MARQUEE_GROUP = 'data-marquee-group'
/** What a story's timeline tells its root when it has settled: the entrance is over. */
export const SETTLED = 'kit:settled'

interface Clock {
  root: HTMLElement
  set(mode: MarqueeMode): void
  scan(): void
  destroy(): void
}

/** An animation as a step of the sequence. One that has ended is left as it is: playing it again would start it over. */
function step(animation: Animation): MarqueeStep {
  return {
    pause: () => void (animation.playState === 'running' && animation.pause()),
    play: () => void (animation.playState === 'paused' && animation.play()),
    cancel: () => animation.cancel(),
  }
}

const NO_STEP: MarqueeStep = { pause() {}, play() {}, cancel() {} }

/**
 * One clock for the marquee lines of `root` that are not inside a group of
 * their own: the page side of `marqueeSequence`. Per pass it reads the lines
 * in view once, then moves each with one compositor animation of
 * `translate`; nothing is measured or laid out while they travel, and there
 * is no timer per line: a rest is an animation without an effect on the
 * group, so a pause holds it with the lines and a hidden tab stops it.
 */
function createClock(root: HTMLElement): Clock {
  const visible = new Set<HTMLElement>()
  const seen = new WeakSet<Element>()
  let shown: readonly HTMLElement[] = []

  const sequence = marqueeSequence<HTMLElement>({
    measure() {
      scan()
      const found = []
      for (const line of visible) {
        if (!line.isConnected) {
          visible.delete(line)
          continue
        }
        const overflow = overflowOf(line.scrollWidth, line.clientWidth)
        found.push({ line, overflow, fontSize: overflow > 0 ? parseFloat(getComputedStyle(line).fontSize) : 0 })
      }
      return found
    },
    rest(ms, done) {
      const timer = root.animate(null, { duration: ms })
      timer.onfinish = done
      return step(timer)
    },
    travel(line, overflow, ms) {
      const text = line.firstElementChild
      if (!text) return NO_STEP
      const run = text.animate({ translate: ['0px 0px', `${-overflow}px 0px`] }, { duration: ms, easing: 'linear', fill: 'forwards' })
      run.onfinish = () => void (line.dataset.run = 'end')
      return step(run)
    },
    show(phase, lines) {
      for (const line of shown) if (!lines.includes(line)) line.removeAttribute('data-run')
      for (const line of lines) line.dataset.run = 'start'
      shown = lines
      if (phase) root.dataset.marqueePhase = phase
      else root.removeAttribute('data-marquee-phase')
    },
  })

  const observer = new IntersectionObserver((entries) => {
    let entered = false
    for (const entry of entries) {
      const line = entry.target as HTMLElement
      if (entry.isIntersecting) {
        entered ||= !visible.has(line)
        visible.add(line)
      } else visible.delete(line)
    }
    if (entered) sequence.entered()
  })

  function scan() {
    for (const line of root.querySelectorAll<HTMLElement>('.kit-marquee')) {
      if (seen.has(line) || line.closest(`[${MARQUEE_GROUP}]`) !== root) continue
      seen.add(line)
      observer.observe(line)
    }
  }

  return {
    root,
    scan,
    set: sequence.set,
    destroy() {
      sequence.set('off')
      observer.disconnect()
    },
  }
}

/**
 * Runs the marquee lines of a group. `root` carries `MARQUEE_GROUP`; lines
 * inside a nested group belong to that one. `signal` is anything that
 * changes when the group's lines do (its rows), so new ones are found.
 */
export function useMarqueeClock(root: RefObject<HTMLElement | null>, mode: MarqueeMode, signal?: unknown): void {
  const clock = useRef<Clock | null>(null)
  // The group's element may mount after the component (a panel that opens): the clock follows it.
  useEffect(() => {
    const element = root.current
    if (clock.current && clock.current.root !== element) {
      clock.current.destroy()
      clock.current = null
    }
    if (!clock.current && element && typeof element.animate === 'function') clock.current = createClock(element)
    clock.current?.scan()
    clock.current?.set(mode)
  }, [root, mode, signal])
  useEffect(
    () => () => {
      clock.current?.destroy()
      clock.current = null
    },
    [],
  )
}

/**
 * The one rule for whether a marquee may run, for every group: its story is
 * the one being visited and is playing (a hold, a pause, the share sheet and
 * a hidden tab stop the story and so the lines), and never under reduced
 * motion or in the opening's preview. A group adds only `ready`, its own
 * reason to wait: the story has not settled, the panel is folding.
 */
export function useMarqueeMode(ready = true): MarqueeMode {
  const slot = useContext(StorySlotContext)
  if (!slot?.active || slot.reducedMotion || slot.reel || !ready) return 'off'
  return slot.playing ? 'on' : 'paused'
}

/** Whether the story of `scope` has settled in this visit: its entrance is over and its lines may run. */
export function useSettled(scope: RefObject<HTMLElement | null>): boolean {
  const slot = useContext(StorySlotContext)
  const visit = slot?.active ? slot.epoch : -1
  const [settled, setSettled] = useState(-2)
  useEffect(() => {
    const root = scope.current
    if (!root) return
    const onSettled = () => setSettled(visit)
    root.addEventListener(SETTLED, onSettled)
    return () => root.removeEventListener(SETTLED, onSettled)
  }, [scope, visit])
  return settled === visit && visit !== -1
}
