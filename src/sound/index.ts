import type * as Cuelume from 'cuelume'
import { useSyncExternalStore } from 'react'
import { JOBS, jobFor, SOUND, type Control, type Job } from './cues'

export { silent, sound, type Job } from './cues'
export { SoundToggle } from './SoundToggle'

type Engine = typeof Cuelume
type Theme = Cuelume.ThemeName

declare global {
  interface Window {
    /** Development: every cue asked for, in order, to check one press plays one cue. */
    __cues?: { job: Job; cue: string; emphasis?: string; direction?: string }[]
  }
}

/**
 * Sound for what a person does, never for what the app does by itself. This
 * module is the only one that knows the palette (Cuelume, synthesised with
 * Web Audio: no files, no requests, nothing stored): everything else names a
 * job. A control gets its cue from what it says it is (`jobFor`), through one
 * listener at the root; code plays the cue for an outcome with `cue(job)`.
 *
 * On from the start, off and on again with `<SoundToggle>`, and kept in
 * memory for the visit only. Reduced motion does not turn it off: that
 * setting is about motion.
 */

/** Playful, each cue its own gesture: a year in review used once for a few minutes, not a tool used all day. */
const THEME: Theme = 'bubble'
const THEMES: readonly string[] = ['default', 'mech', 'bubble', 'press']

/** The four materials can be heard on `localhost`: `?sound=default|mech|bubble|press`. */
function theme(): Theme {
  if (!import.meta.env.DEV || typeof location === 'undefined') return THEME
  const asked = new URLSearchParams(location.search).get('sound')
  return asked !== null && THEMES.includes(asked) ? (asked as Theme) : THEME
}

let on = true
let engine: Engine | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

/** The palette is its own chunk, fetched once the page is up: the first paint does not pay for it, and a cue asked for before it arrives is dropped. */
function load(): Promise<void> {
  return (loading ??= import('cuelume').then(
    (loaded) => {
      loaded.setTheme(theme())
      loaded.setEnabled(on)
      engine = loaded
    },
    // Without the palette the app is silent and whole.
    () => undefined,
  ))
}

export interface CueContext {
  direction?: 'forward' | 'back'
  /** What did the pressing: a touch sounds softer than a click, a key shorter. */
  input?: 'mouse' | 'touch' | 'pen' | 'keyboard'
}

/** Plays the cue of a job. Nothing when sound is off, and nothing breaks where audio is blocked or missing. */
export function cue(job: Job, context: CueContext = {}): void {
  if (!on) return
  const spec = JOBS[job]
  const direction = context.direction ?? ('direction' in spec ? spec.direction : undefined)
  const emphasis = 'emphasis' in spec ? spec.emphasis : undefined
  if (import.meta.env.DEV && typeof window !== 'undefined') (window.__cues ??= []).push({ job, cue: spec.cue, emphasis, direction })
  engine?.play(spec.cue, { emphasis, direction, input: context.input })
}

export function soundOn(): boolean {
  return on
}

/** Turns sound off or on. Call it from the press that does it: turning it on starts audio inside that gesture. */
export function setSound(value: boolean): void {
  if (value === on) return
  on = value
  engine?.setEnabled(value)
  if (value) void engine?.unlock()
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSound(): boolean {
  return useSyncExternalStore(subscribe, soundOn, soundOn)
}

/** What the rule reads a control from: itself, or the nearest thing that names a job. */
const CONTROLS = `[${SOUND}], button, a[href], input, select, summary, [role="button"], [role="radio"], [role="switch"], [role="checkbox"]`

const state = (element: Element, name: string): boolean | null => {
  const value = element.getAttribute(name)
  return value === 'true' ? true : value === 'false' ? false : null
}

function describe(element: Element): Control {
  const box = element instanceof HTMLInputElement ? element : null
  const input = box?.type ?? null
  const role = element.getAttribute('role')
  const kind =
    input === 'checkbox' || role === 'switch' || role === 'checkbox'
      ? 'checkbox'
      : input === 'radio' || role === 'radio'
        ? 'radio'
        : element instanceof HTMLButtonElement || role === 'button'
          ? 'button'
          : element instanceof HTMLAnchorElement
            ? 'link'
            : 'other'
  // The browser flips a native box before it dispatches the click, so its state before the press is the opposite of what it reads now.
  // A native radio reads chosen either way: it is taken as not yet chosen.
  const native = input === 'checkbox' ? !box?.checked : input === 'radio' ? false : null
  return {
    named: element.getAttribute(SOUND),
    kind,
    disabled: element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true',
    // ARIA states still read as they were: this runs before the click is handled.
    pressed: state(element, 'aria-pressed'),
    expanded: state(element, 'aria-expanded'),
    checked: native ?? state(element, 'aria-checked'),
    oneWay: element.closest('[data-one-way]') !== null,
  }
}

/** One cue per press, for presses a person made: a click the code dispatches is not one. Capture, so the control is read as it was. */
function onClick(event: MouseEvent): void {
  if (!on || !event.isTrusted || !(event.target instanceof Element)) return
  const control = event.target.closest(CONTROLS)
  const played = control && jobFor(describe(control))
  if (!played) return
  const pointer = event instanceof PointerEvent ? event.pointerType : ''
  const input = pointer === 'mouse' || pointer === 'touch' || pointer === 'pen' ? pointer : event.detail === 0 ? 'keyboard' : undefined
  cue(played.job, { direction: played.direction, input })
}

/** The first press starts audio and builds its output there, so the first cue does not pay for that. */
function onFirstGesture(): void {
  if (on) void load().then(() => engine?.unlock())
}

/** Wires sound up for the page: call once, at the root. Returns its undo. */
export function startSound(): () => void {
  void load()
  document.addEventListener('click', onClick, true)
  const gestures = ['pointerup', 'keydown'] as const
  for (const gesture of gestures) document.addEventListener(gesture, onFirstGesture, { capture: true, once: true })
  return () => {
    document.removeEventListener('click', onClick, true)
    for (const gesture of gestures) document.removeEventListener(gesture, onFirstGesture, true)
  }
}
