import { useContext, useEffect, useRef, useState, type RefObject } from 'react'
import { StorySlotContext } from '../types'
import { distanceOf, MARQUEE, marqueeSequence, type MarqueeMode, type MarqueeStep } from './marquee-rules'

/** The attribute of the element whose clock runs the marquee lines inside it. */
export const MARQUEE_GROUP = 'data-marquee-group'
/** What a story's timeline tells its root when it has settled: the entrance is over. */
export const SETTLED = 'kit:settled'

const COPY = 'kit-marquee-copy'
/** The sizes of the two soft edges: registered lengths (`marquee.css`), so they can be eased. */
const FADE_START = '--kit-marquee-start'
const FADE_END = '--kit-marquee-end'
const FADE = `${MARQUEE.fade}em`
/**
 * Where `@property` is not supported a custom property cannot be eased: the fades switch there, by `data-run`
 * alone. Its rule interface says so; `CSS.registerProperty` is supported a little more widely than the at-rule.
 */
const EASES_FADES = typeof CSSPropertyRule !== 'undefined'
/** An even gain and an even loss of speed (`y = x²` and its mirror): they meet the cruise at its own speed. */
const GATHER = 'cubic-bezier(0.3333, 0, 0.6667, 0.3333)'
const SLOW = 'cubic-bezier(0.3333, 0.6667, 0.6667, 1)'

interface Clock {
  root: HTMLElement
  set(mode: MarqueeMode): void
  scan(): void
  destroy(): void
}

/** Animations as a step of the sequence. One that has ended is left as it is: playing it again would start it over. */
function step(animations: readonly Animation[]): MarqueeStep {
  return {
    pause: () => animations.forEach((animation) => animation.playState === 'running' && animation.pause()),
    play: () => animations.forEach((animation) => animation.playState === 'paused' && animation.play()),
    cancel: () => animations.forEach((animation) => animation.cancel()),
  }
}

/**
 * The copy that follows a running line's text: decoration. It is an empty
 * element whose text is drawn by its `::before`, so the name is in the
 * document once (find-in-page and copying get it once), and it is hidden from
 * assistive technology. It exists only while its line runs.
 */
function copyOf(line: HTMLElement, text: Element): void {
  let copy = line.lastElementChild
  if (!copy?.classList.contains(COPY)) {
    copy = document.createElement('span')
    copy.className = COPY
    copy.setAttribute('aria-hidden', 'true')
    ;(copy as HTMLElement).style.marginInlineStart = `${MARQUEE.gap}em`
    line.append(copy)
  }
  const name = text.textContent ?? ''
  if (copy.getAttribute('data-text') !== name) copy.setAttribute('data-text', name)
}

/**
 * One clock for the marquee lines of `root` that are not inside a group of
 * their own: the page side of `marqueeSequence`. Per pass it reads the lines
 * in view once, then moves each line's text and copy with compositor
 * animations of `translate`; nothing is measured or laid out while they
 * travel, and there is no timer per line.
 *
 * A run touches the line and nothing above it: the line gains `data-run`
 * (`rest` or `go`), the size of its fades and its copy; its text and copy
 * gain an animation of `translate`, and the line itself one of its leading
 * fade, all of the same length, so a pause holds them together. The row, the
 * list and the group get no attribute, class, style or animation (a rest is
 * an animation without a target), so the layers above a list being scrolled
 * do not change when a run starts, lands or pauses.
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
        const text = line.firstElementChild
        if (!line.isConnected || !text) {
          visible.delete(line)
          continue
        }
        const textWidth = text.getBoundingClientRect().width
        const boxWidth = line.clientWidth
        const fontSize = textWidth - boxWidth > 1 ? parseFloat(getComputedStyle(line).fontSize) : 0
        found.push({ line, distance: distanceOf(textWidth, boxWidth, fontSize), fontSize })
      }
      return found
    },
    rest(ms, done) {
      // An animation of nothing: a timer that pauses with the lines and belongs to no element.
      const timer = new Animation(new KeyframeEffect(null, null, { duration: ms }), document.timeline)
      timer.onfinish = done
      timer.play()
      return step([timer])
    },
    travel(line, { distance, duration, lead, settle, clear }) {
      const at = (ms: number) => ms / duration
      // Text and copy move as one: they gather speed, cruise, and slow into the rest. At the end the offset is
      // gone and the copy is out of view again: the text sits where the copy had just arrived, so the frame does not change.
      const way = [
        { translate: '0px 0px', offset: 0, easing: GATHER },
        { translate: `${-lead.px}px 0px`, offset: at(lead.ms), easing: 'linear' },
        { translate: `${settle.px - distance}px 0px`, offset: at(duration - settle.ms), easing: SLOW },
        { translate: `${-distance}px 0px`, offset: 1 },
      ]
      const runs = Array.from(line.children, (part) => part.animate(way, { duration }))
      if (runs[0]) runs[0].onfinish = () => void (line.dataset.run === 'go' && (line.dataset.run = 'rest'))
      // The leading fade comes in while the text gathers speed, and leaves while only the gap is under it:
      // none is left when the copy lands.
      if (EASES_FADES) {
        runs.push(
          line.animate(
            [
              { [FADE_START]: '0px', offset: 0 },
              { [FADE_START]: FADE, offset: at(lead.ms) },
              { [FADE_START]: FADE, offset: at(clear.from) },
              { [FADE_START]: '0px', offset: at(clear.to) },
              { [FADE_START]: '0px', offset: 1 },
            ],
            { duration },
          ),
        )
      }
      return step(runs)
    },
    show(phase, lines) {
      for (const line of shown) {
        if (lines.includes(line)) continue
        line.removeAttribute('data-run')
        line.style.removeProperty('--kit-marquee-fade')
        if (line.lastElementChild?.classList.contains(COPY)) line.lastElementChild.remove()
      }
      for (const line of lines) {
        if (phase && line.dataset.run === undefined) {
          line.style.setProperty('--kit-marquee-fade', FADE)
          // Its ellipsis gives way to a soft edge that grows in, instead of being swapped for one.
          if (EASES_FADES) line.animate({ [FADE_END]: ['0px', FADE] }, { duration: MARQUEE.leadIn, easing: 'ease-out' })
        }
        if (phase && line.dataset.run !== phase) line.dataset.run = phase
        if (line.firstElementChild) copyOf(line, line.firstElementChild)
      }
      shown = lines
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
    if (!clock.current && element && typeof element.animate === 'function' && typeof KeyframeEffect === 'function') clock.current = createClock(element)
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
