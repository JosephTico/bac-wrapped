import gsap from 'gsap'
import { useContext } from 'react'
import { StorySlotContext, useStory, type StoryRuntime, type UseStoryOptions } from '../types'
import { motion, type MotionTokens } from './motion'

type Targets = gsap.TweenTarget

export interface StoryTimelineOptions extends UseStoryOptions {
  /** `T_reveal`: the teaser rolls away and the reveal begins. Default 2.6. */
  reveal?: number
  /** `T_settle`: the composition is final and the share bar appears. */
  settle: number
  /** False for a story without a teaser beat (`cover`, `summary`). */
  teaser?: boolean
  /**
   * `draw` (default) draws every livery band at 0.2. `manual` leaves the
   * bands hidden for the story to `beats.draw()` when it wants them.
   */
  livery?: 'draw' | 'manual'
}

/** Storyboard motion as one-line calls. Times are seconds on the story clock. */
export interface Beats {
  reveal: number
  settle: number
  motion: MotionTokens
  /** Frame units in px, for distances GSAP has to tween. */
  cqi(value: number): number
  cqb(value: number): number
  /** Elements inside this story matching a selector, in document order. */
  select(selector: string): Element[]
  /** Hidden until `at`, then shown with no motion. */
  show(targets: Targets, at: number): void
  /** A placard dropping into its holder: 14cqb from above, `--ease-detent`. */
  drop(targets: Targets, at: number, vars?: gsap.TweenVars): void
  /** Fitted lines stretching from 50% to their fitted width. Pass `[data-fit-line]` elements. */
  stretch(targets: Targets, at: number, vars?: gsap.TweenVars): void
  /** `drop` and `stretch` together, lines `--stagger-line` apart: how a fitted block arrives. */
  land(lines: Targets, at: number, vars?: gsap.TweenVars): void
  /** A sentence fading up 12px. */
  fadeUp(targets: Targets, at: number, vars?: gsap.TweenVars): void
  /** A sticker popping from 0.25 to 1 with `--ease-bounce`. */
  pop(targets: Targets, at: number, vars?: gsap.TweenVars): void
  /** Counts a figure, writing `format(value)` into the element. */
  count(target: string | Element, at: number, options: CountOptions): void
  /** Rolls the cells of a `<Counter>` to their digits, last digit first. */
  roll(counter: string | Element, at: number): void
  /** Draws livery bands along their path. Default: every band, thick first. */
  draw(at: number, bands?: Targets): void
  /** Slides the livery 8cqi along its path and back over `--duration-reveal`. */
  kick(at: number, livery?: Targets): void
  /** Moves the whole frame down by `cqb` and back: punctuation for one beat. */
  nudge(at: number, cqb: number): void
}

export interface CountOptions {
  from?: number
  to: number
  format(value: number): string
  /** Seconds. Default `--duration-count`. */
  duration?: number
  ease?: gsap.TweenVars['ease']
}

/**
 * The standard story timeline. Declares the fixed beats so a story only
 * writes its reveal:
 *
 * - `0.2` livery draws (`--duration-stripe`, thick band first, 120 ms apart);
 * - `0.5` the `<Teaser>` drops in, each line stretching 50% → fitted;
 * - `reveal` the teaser rolls up out of the frame in 0.4 s; `build` runs from here;
 * - `settle` the story reports itself settled (share bar in).
 *
 * Under reduced motion the player jumps the timeline to its end, the teaser
 * is laid out as a line at y 14% and never animates, and the livery is still.
 *
 * ```tsx
 * const story = useStoryTimeline({ settle: 5.4 }, (tl, at) => {
 *   at.drop('.movements-placard', at.reveal)
 *   at.roll('[data-counter]', 2.9)
 *   at.fadeUp('.movements-line', 4.8, { stagger: 0.3 })
 * })
 * return <Story story={story} livery="arc" teaser={teaser}>…</Story>
 * ```
 */
export function useStoryTimeline(options: StoryTimelineOptions, build: (timeline: gsap.core.Timeline, at: Beats) => void): StoryRuntime {
  const { reveal = 2.6, settle, teaser = true, livery = 'draw' } = options
  const reducedMotion = useContext(StorySlotContext)?.reducedMotion ?? false
  return useStory(
    (tl, { root, settled }) => {
      const select = gsap.utils.selector(root)
      const tokens = motion()
      const { ease, duration, stagger } = tokens
      const frame = root.getBoundingClientRect()
      const cqi = (value: number) => (frame.width * value) / 100
      const cqb = (value: number) => (frame.height * value) / 100
      const appear = { autoAlpha: 1, duration: duration.quick, ease: 'none' }

      const at: Beats = {
        reveal,
        settle,
        motion: tokens,
        cqi,
        cqb,
        select,
        show(targets, time) {
          tl.fromTo(targets, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.001 }, time)
        },
        drop(targets, time, vars) {
          tl.fromTo(targets, { autoAlpha: 0 }, { ...appear, stagger: vars?.stagger }, time)
          tl.fromTo(targets, { y: -cqb(14) }, { y: 0, duration: duration.beat, ease: ease.detent, ...vars }, time)
        },
        stretch(targets, time, vars) {
          tl.fromTo(targets, { '--stretch-in': 0 }, { '--stretch-in': 1, duration: duration.beat, ease: ease.detent, stagger: stagger.line, ...vars }, time)
        },
        land(lines, time, vars) {
          at.drop(lines, time, { stagger: stagger.line, ...vars })
          at.stretch(lines, time, vars)
        },
        fadeUp(targets, time, vars) {
          tl.fromTo(targets, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: duration.fast * 2, ease: ease.smoothOut, ...vars }, time)
        },
        pop(targets, time, vars) {
          tl.fromTo(targets, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.001, stagger: vars?.stagger }, time)
          tl.fromTo(targets, { scale: 0.25 }, { scale: 1, duration: duration.fast * 2, ease: ease.bounce, ...vars }, time)
        },
        count(target, time, { from = 0, to, format, duration: seconds = duration.count, ease: curve = ease.count }) {
          const element = typeof target === 'string' ? select(target)[0] : target
          if (!element) return
          const state = { value: from }
          tl.fromTo(
            state,
            { value: from },
            {
              value: to,
              duration: seconds,
              ease: curve,
              onUpdate: () => {
                element.textContent = format(Math.round(state.value))
              },
            },
            time,
          )
        },
        roll(counter, time) {
          const element = typeof counter === 'string' ? select(counter)[0] : counter
          if (!element) return
          const strips = Array.from(element.querySelectorAll<HTMLElement>('[data-cell-strip]')).reverse()
          strips.forEach((strip, index) => {
            const start = time + index * 0.09
            const cells = strip.childElementCount
            tl.fromTo(strip, { yPercent: (-100 * (cells - 1)) / cells }, { yPercent: 0, duration: 1.4, ease: ease.count }, start)
            // 3px of vertical blur while the cell is still moving fast.
            tl.set(strip, { filter: 'url(#kit-roll-blur)' }, start)
            tl.set(strip, { filter: 'none' }, start + 0.55)
          })
        },
        draw(time, bands = select('[data-livery-band]')) {
          tl.fromTo(bands, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: duration.stripe, ease: 'power2.inOut', stagger: 0.12 }, time)
        },
        kick(time, target = select('[data-livery-kick]')) {
          const distance = cqi(8)
          tl.to(
            target,
            {
              x: (_, element: Element) => Number(element.getAttribute('data-dx')) * distance,
              y: (_, element: Element) => Number(element.getAttribute('data-dy')) * distance,
              duration: duration.reveal / 2,
              ease: 'power2.out',
              yoyo: true,
              repeat: 1,
            },
            time,
          )
        },
        nudge(time, amount) {
          tl.to(root, { y: cqb(amount), duration: 0.09, ease: 'power2.out', yoyo: true, repeat: 1 }, time)
        },
      }

      if (livery === 'draw') at.draw(0.2)
      else tl.set(select('[data-livery-band]'), { strokeDashoffset: 1 }, 0)

      const block = select('[data-teaser]')[0]
      if (teaser && block && !reducedMotion) {
        at.land(select('[data-teaser] [data-fit-line]'), 0.5)
        tl.to(block, { y: () => -(block.offsetTop + block.offsetHeight + cqb(2)), duration: 0.4, ease: ease.roll }, reveal)
        tl.set(block, { autoAlpha: 0 }, reveal + 0.4)
      }

      build(tl, at)
      tl.call(settled, [], settle)
    },
    { ...options, dependencies: [...(options.dependencies ?? []), reveal, settle, teaser, livery, reducedMotion] },
  )
}
