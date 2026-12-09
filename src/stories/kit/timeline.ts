import gsap from 'gsap'
import { useContext, useLayoutEffect, useState } from 'react'
import { firstMotion, StorySlotContext, useStory, type StoryRuntime, type UseStoryOptions } from '../types'
import { motion, type MotionTokens } from './motion'
import { SETTLED } from './useMarquee'

type Targets = gsap.TweenTarget

export interface StoryTimelineOptions extends UseStoryOptions {
  /** `T_reveal`: the teaser rolls away and the reveal begins. Default 2.6. */
  reveal?: number
  /** `T_settle`: the composition is final and the share bar appears. */
  settle: number
  /** False for a story without a teaser beat (`cover`, `summary`). */
  teaser?: boolean
  /**
   * `draw` (default) draws every livery band with the story's first beat.
   * `manual` leaves the bands hidden for the story to `beats.draw()` when
   * it wants them.
   */
  livery?: 'draw' | 'manual'
}

/** Where a story with a teaser begins: its teaser lands here, and nothing of it is placed earlier. */
const OPENING = 0.5

/** Storyboard motion as one-line calls. Times are seconds on the story clock. */
export interface Beats {
  /** The story's first beat, with its teaser. A livery a story draws by hand at the start goes here, never before it. */
  opening: number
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
  /**
   * Keeps controls out of reach until `at`: no taps (they pass through to
   * the player, as anywhere else on the frame) and no focus. For a `<Flip>`
   * or a button that is on screen before its story is ready to be touched.
   */
  arm(targets: Targets, at: number): void
  /** The story's `<TouchLabel>` fades in: call it for when the element it points at has finished arriving. */
  touch(at: number): void
  /**
   * Counts a figure, writing `format(value)` into the element. A count of
   * 1.2 s or more builds up: it runs to 96%, crawls, and lands its last
   * stretch in one step at `at + duration`, followed by `impact`. The count
   * always ends at `at + duration`. Returns that time.
   */
  count(target: string | Element, at: number, options: CountOptions): number
  /**
   * Rolls the cells of a `<Counter>` like a slot machine: every cell spins,
   * they lock one after another from the last digit to the first, the first
   * digit hangs one step short for a held beat, lands, and the board takes
   * the `impact`. Takes `rollDuration(digits)` seconds unless `duration`
   * says otherwise. Returns the time the figure lands: schedule the
   * supporting lines after it.
   */
  roll(counter: string | Element, at: number, options?: RollOptions): number
  /**
   * The hit when a figure lands: the target punches up in scale and settles
   * with one overshoot, the livery kicks and the frame nudges. `count` and
   * `roll` call it; call it yourself for any other reveal. Strength 1 is a
   * punch to 1.07 and a 0.6cqb nudge; 2 is the storyboard's strongest.
   */
  impact(targets: Targets, at: number, strength?: number): void
  /**
   * The punch of `impact` alone, with no kick and no nudge: a landing that
   * is not the story's big one (an earlier milestone, a second figure).
   */
  punch(targets: Targets, at: number, strength?: number): void
  /** Draws livery bands along their path. Default: every band, thick first. */
  draw(at: number, bands?: Targets): void
  /**
   * The livery reacts: its bands swell and the cuts travelling along them
   * surge, over `--duration-reveal`. It never leaves its footprint, so text
   * stays clear. Default: every livery in the story. `strength` scales it:
   * 1 by default, 0.4 a nod, 1.2 the most the footprint's margin allows.
   */
  kick(at: number, livery?: Targets, strength?: number): void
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
  /** False runs one plain eased count with no crawl before the landing (a leg of a longer count). */
  buildUp?: boolean
  /** False lands without the punch, kick and nudge. */
  impact?: boolean
}

export interface RollOptions {
  /** Seconds from the start of the spin to the landing. Default `rollDuration(digits)`. */
  duration?: number
  /** False lands without the punch, kick and nudge. */
  impact?: boolean
}

/** Seconds of the default roll: the first spin, the gap between locks, the held beat, the landing. */
const ROLL = { spin: 1.4, gap: 0.45, hold: 0.55, land: 0.22 }

/**
 * How long `at.roll` takes for a figure with this many digits, from the
 * start of the spin to the landing: 2.2 s for one digit, 3.5 s for four.
 * Use it to place `settle` and the beats that follow a counter.
 */
export function rollDuration(digits: number): number {
  return ROLL.spin + Math.max(0, digits - 1) * ROLL.gap + ROLL.hold + ROLL.land
}

/** Adds one livery kick to a timeline. `groups` are `[data-livery-kick]` elements. */
function addKick(tl: gsap.core.Timeline, groups: Element[], time: number, seconds: number, strength = 1): void {
  if (groups.length === 0) return
  // The swell stays inside the 1.5cqi the keep-out leaves around every band.
  const peak = Math.min(1.2, Math.max(0.3, strength))
  tl.fromTo(groups, { '--kick': 0 }, { '--kick': peak, duration: 0.1, ease: 'power2.out' }, time)
  tl.to(groups, { '--kick': 0, duration: seconds - 0.1, ease: 'elastic.out(1, 0.45)' }, time + 0.1)
  // The cuts already travel on a CSS loop; the kick runs that loop ahead by a period and a half.
  const cuts = groups.flatMap((group) => Array.from(group.querySelectorAll('[data-livery-cut]')))
  const surge = { t: 0 }
  let last = 0
  tl.fromTo(
    surge,
    { t: 0 },
    {
      t: 1,
      duration: seconds,
      ease: 'power3.out',
      onUpdate: () => {
        const step = surge.t - last
        last = surge.t
        if (step <= 0) return
        for (const cut of cuts) {
          for (const animation of cut.getAnimations()) {
            const period = Number(animation.effect?.getComputedTiming().duration) || 0
            animation.currentTime = (Number(animation.currentTime) || 0) + step * period * 1.5 * peak
          }
        }
      },
    },
    time,
  )
}

/**
 * Kicks every livery inside `scope` now, outside the story timeline: for a
 * tap handler (a right answer, a card turning). Wrap the handler in
 * `story.contextSafe` so the tween is cleaned up with the story.
 */
export function kickLivery(scope: Element | null): void {
  if (!scope) return
  addKick(gsap.timeline(), Array.from(scope.querySelectorAll('[data-livery-kick]')), 0, motion().duration.reveal)
}

/**
 * The standard story timeline. Declares the fixed beats so a story only
 * writes its reveal:
 *
 * - `0.5` the `<Teaser>` drops in, each line stretching 50% → fitted, and the
 *   livery draws with it (`--duration-stripe`, thick band first, 120 ms apart);
 * - `reveal` the teaser rolls up out of the frame in 0.4 s; `build` runs from here;
 * - `settle` the story reports itself settled (share bar in).
 *
 * A story plays from its first beat. The half second before the teaser stays
 * on the timeline so every story's times are where the storyboard has them,
 * and is never played: a story that has arrived starts at once.
 *
 * Under reduced motion the player jumps the timeline to its end, the teaser
 * is not rendered, and the livery is still. In a reel (the upload page's
 * preview) the story is out of its place in the sequence: its teaser is
 * left out too, and it starts just before its reveal.
 *
 * ```tsx
 * const landed = 3 + rollDuration(String(value).length)
 * const story = useStoryTimeline({ settle: landed + 2 }, (tl, at) => {
 *   at.drop('.purchases-placard', at.reveal)
 *   at.roll('[data-counter]', 3)
 *   at.fadeUp('.purchases-line', landed + 1, { stagger: 0.3 })
 * })
 * return <Story story={story} livery="arc" teaser={teaser}>…</Story>
 * ```
 */
export function useStoryTimeline(options: StoryTimelineOptions, build: (timeline: gsap.core.Timeline, at: Beats) => void): StoryRuntime {
  const { reveal = 2.6, settle, teaser = true, livery = 'draw' } = options
  const slot = useContext(StorySlotContext)
  const reducedMotion = slot?.reducedMotion ?? false
  const inReel = slot?.reel !== undefined
  // Bumped when a fitted block inside the story changes its lines: the tweens must target the new ones.
  const [layout, setLayout] = useState(0)
  const runtime = useStory(
    (tl, { root, settled }) => {
      const select = gsap.utils.selector(root)
      const tokens = motion()
      const { ease, duration, stagger } = tokens
      // Layout size, not a client rect: the frame may be mid-roll.
      const cqi = (value: number) => (root.clientWidth * value) / 100
      const cqb = (value: number) => (root.clientHeight * value) / 100
      const appear = { autoAlpha: 1, duration: duration.quick, ease: 'none' }
      /** Times the frame already takes a hit at, so figures landing together share one. */
      const hits: number[] = []
      const kicks: number[] = []
      /** When the first count of each element starts: until then the element shows that count's first value. */
      const counted = new Map<Element, number>()
      /** The elements a helper was handed: a selector is looked up inside the story; a missing or empty target is no tween, and no GSAP warning. */
      const pick = (targets: Targets): Element[] =>
        typeof targets === 'string' ? select(targets) : gsap.utils.toArray<Element | null | undefined>(targets as Element[]).filter((target): target is Element => target instanceof Element)

      const at: Beats = {
        opening: OPENING,
        reveal,
        settle,
        motion: tokens,
        cqi,
        cqb,
        select,
        show(targets, time) {
          const found = pick(targets)
          if (found.length > 0) tl.fromTo(found, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.001 }, time)
        },
        drop(targets, time, vars) {
          const found = pick(targets)
          if (found.length === 0) return
          tl.fromTo(found, { autoAlpha: 0 }, { ...appear, stagger: vars?.stagger }, time)
          tl.fromTo(found, { y: -cqb(14) }, { y: 0, duration: duration.beat, ease: ease.detent, ...vars }, time)
        },
        stretch(targets, time, vars) {
          const found = pick(targets)
          if (found.length === 0) return
          tl.fromTo(found, { '--stretch-in': 0 }, { '--stretch-in': 1, duration: duration.beat, ease: ease.detent, stagger: stagger.line, ...vars }, time)
        },
        land(lines, time, vars) {
          const found = pick(lines)
          at.drop(found, time, { stagger: stagger.line, ...vars })
          at.stretch(found, time, vars)
        },
        fadeUp(targets, time, vars) {
          const found = pick(targets)
          if (found.length > 0) tl.fromTo(found, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: duration.fast * 2, ease: ease.smoothOut, ...vars }, time)
        },
        pop(targets, time, vars) {
          const found = pick(targets)
          if (found.length === 0) return
          tl.fromTo(found, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.001, stagger: vars?.stagger }, time)
          tl.fromTo(found, { scale: 0.25 }, { scale: 1, duration: duration.fast * 2, ease: ease.bounce, ...vars }, time)
        },
        arm(targets, time) {
          const found = pick(targets)
          if (found.length === 0) return
          // `inert` is a property of the element, not a style: set from a counter the timeline moves both ways.
          const state = { armed: 0 }
          const apply = () => {
            for (const element of found) (element as HTMLElement).inert = state.armed < 1
          }
          apply()
          tl.fromTo(state, { armed: 0 }, { armed: 1, duration: 0.001, ease: 'none', onUpdate: apply }, time)
        },
        touch(time) {
          // The label's own opacity; its breathing is on the words inside it, so the two never fight.
          const found = select('[data-touch]')
          if (found.length > 0) tl.fromTo(found, { autoAlpha: 0 }, { autoAlpha: 1, duration: duration.fast * 2, ease: 'none' }, time)
        },
        count(target, time, { from = 0, to, format, duration: seconds = duration.count, ease: curve = ease.count, buildUp = true, impact = true }) {
          const element = typeof target === 'string' ? select(target)[0] : target
          const end = time + seconds
          if (!element) return end
          let share = 0
          // The text is written by a setter, never by `onUpdate` or at build. A replay seeks back to 0, and a seek fires no callbacks:
          // the figure would keep its last value. And several counts of one element would each write their first value at build,
          // leaving the last one's on show until the first count starts.
          const state = {
            get share() {
              return share
            },
            set share(value: number) {
              share = value
              element.textContent = format(Math.round(from + (to - from) * value))
            },
          }
          if (buildUp && seconds >= 1.2) {
            // Fast, then a crawl just short of the figure, then the last stretch in one step.
            const run = seconds * 0.72
            tl.fromTo(state, { share: 0 }, { share: 0.96, duration: run, ease: curve, immediateRender: false }, time)
            tl.to(state, { share: 0.992, duration: seconds - run - 0.02, ease: 'none' }, time + run)
            tl.to(state, { share: 1, duration: 0.02, ease: 'none' }, end - 0.02)
          } else {
            tl.fromTo(state, { share: 0 }, { share: 1, duration: seconds, ease: curve, immediateRender: false }, time)
          }
          if (time < (counted.get(element) ?? Infinity)) {
            counted.set(element, time)
            state.share = 0
          }
          if (impact) at.impact(element, end, seconds >= 1.2 ? 1 : 0.5)
          return end
        },
        roll(counter, time, options = {}) {
          const element = typeof counter === 'string' ? select(counter)[0] : counter
          if (!element) return time
          const strips = Array.from(element.querySelectorAll<HTMLElement>('[data-cell-strip]')).reverse()
          const natural = rollDuration(strips.length)
          const pace = (options.duration ?? natural) / natural
          const landed = time + natural * pace
          strips.forEach((strip, index) => {
            const cells = strip.childElementCount
            const first = index === strips.length - 1
            const start = time + index * 0.04
            const lock = time + (ROLL.spin + index * ROLL.gap) * pace
            // A steady spin, then the brake over the last 0.9 s: the digits tick by slower and slower.
            const brake = Math.min(0.5, (0.9 * pace) / (lock - start))
            const speed = 1 / (1 - brake / 2)
            const spin = (t: number) => (t <= 1 - brake ? speed * t : 1 - (speed * (1 - t) ** 2) / (2 * brake))
            // The strip is one row tall, so 100% is one digit. The first digit stops one step short, hangs there, then lands.
            tl.fromTo(strip, { yPercent: -100 * (cells - 1) }, { yPercent: first ? -100 : 0, duration: lock - start, ease: spin }, start)
            if (first) tl.to(strip, { yPercent: 0, duration: ROLL.land * pace, ease: ease.snap }, landed - ROLL.land * pace)
            // 3px of vertical blur while the cell is at full speed.
            tl.set(strip, { filter: 'url(#kit-roll-blur)' }, start)
            tl.set(strip, { filter: 'none' }, start + (lock - start) * (1 - brake))
            // Each cell clunks as it locks.
            if (strip.parentElement) tl.fromTo(strip.parentElement, { y: 0 }, { y: cqb(0.5), duration: 0.07, ease: 'power2.out', yoyo: true, repeat: 1 }, first ? landed : lock - 0.05)
          })
          if (options.impact !== false) at.impact(element.closest('.kit-placard') ?? element, landed)
          return landed
        },
        impact(targets, time, strength = 1) {
          at.punch(targets, time, strength)
          if (hits.some((hit) => Math.abs(hit - time) < 0.3)) return
          hits.push(time)
          at.kick(time, undefined, strength)
          at.nudge(time, 0.6 * strength)
        },
        punch(targets, time, strength = 1) {
          const found = pick(targets)
          if (found.length === 0) return
          tl.fromTo(found, { scale: 1 }, { scale: 1 + 0.07 * strength, duration: 0.09, ease: 'power2.out' }, time)
          tl.to(found, { scale: 1, duration: 0.5, ease: ease.detent }, time + 0.09)
        },
        draw(time, bands = select('[data-livery-band]')) {
          const found = pick(bands)
          if (found.length > 0) tl.fromTo(found, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: duration.stripe, ease: 'power2.inOut', stagger: 0.12 }, time)
        },
        kick(time, target, strength = 1) {
          if (target === undefined) {
            // One kick at a time: a second one on its heels would cut the first short.
            if (kicks.some((kick) => Math.abs(kick - time) < 0.3)) return
            kicks.push(time)
          }
          addKick(tl, gsap.utils.toArray<Element>(target ?? select('[data-livery-kick]')), time, duration.reveal, strength)
        },
        nudge(time, amount) {
          tl.to(root, { y: cqb(amount), duration: 0.09, ease: 'power2.out', yoyo: true, repeat: 1 }, time)
        },
      }

      if (livery === 'manual') tl.set(select('[data-livery-band]'), { strokeDashoffset: 1 }, 0)

      const block = select('[data-teaser]')[0]
      if (teaser && block && !reducedMotion && !inReel) {
        at.land(select('[data-teaser] [data-fit-line]'), OPENING)
        tl.to(block, { y: () => -(block.offsetTop + block.offsetHeight + cqb(2)), duration: 0.4, ease: ease.roll }, reveal)
        tl.set(block, { autoAlpha: 0 }, reveal + 0.4)
      }

      build(tl, at)
      // The livery draws with the story's first beat: nothing leads it. In a reel the story starts past its entrance, its livery already drawn.
      if (livery === 'draw') at.draw(inReel ? 0 : firstMotion(tl))
      tl.call(settled, [], settle)
      // The entrance is over: the story's marquee lines may run.
      tl.call(() => void root.dispatchEvent(new CustomEvent(SETTLED)), [], settle)
    },
    // Just before the reveal, so a call placed on it still fires.
    { ...options, reelStart: teaser ? Math.max(0, reveal - 0.05) : 0, dependencies: [...(options.dependencies ?? []), reveal, settle, teaser, livery, reducedMotion, inReel, layout] },
  )
  const { scope } = runtime
  useLayoutEffect(() => {
    const root = scope.current
    if (!root) return
    const rebuild = () => setLayout((count) => count + 1)
    root.addEventListener('kit:relayout', rebuild)
    return () => root.removeEventListener('kit:relayout', rebuild)
  }, [scope])
  return runtime
}
