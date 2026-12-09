import type { Emphasis, SoundName } from 'cuelume'

/** One cue of the palette, with how much the action matters and which way it goes. */
export interface CueSpec {
  cue: SoundName
  emphasis?: Emphasis
  direction?: 'forward' | 'back'
}

/**
 * What each thing a person does sounds like: our jobs on the left, the
 * palette's cue on the right, chosen from Cuelume's "Which cue?" table by the
 * job and never by ear. Quiet for what is frequent or secondary, strong for
 * the moments that matter. A new version of the palette changes this file.
 */
export const JOBS = {
  /** A button with no meaning of its own beyond being pressed. */
  press: { cue: 'tap', emphasis: 'subtle' },
  /** The page's main action. */
  primary: { cue: 'tap' },
  /** Files let go over the page. */
  drop: { cue: 'tap', emphasis: 'strong' },
  /** One of several: an option, an answer, a card brought forward. */
  choose: { cue: 'select' },
  /** Between two states and back: a switch, a checkbox, a board that turns over. */
  switch: { cue: 'toggle' },
  /** A row or a board opens, and folds. */
  expand: { cue: 'open', emphasis: 'subtle' },
  collapse: { cue: 'close', emphasis: 'subtle' },
  /** A file leaves the list. */
  remove: { cue: 'close', emphasis: 'subtle' },
  'sheet-open': { cue: 'open' },
  'sheet-close': { cue: 'close' },
  /** The player closes. */
  leave: { cue: 'close' },
  /** Everything loaded is thrown away. */
  'start-over': { cue: 'close', emphasis: 'strong' },
  /** To the next or the previous story, or board inside a story: the most frequent one. */
  next: { cue: 'navigate', emphasis: 'subtle', direction: 'forward' },
  previous: { cue: 'navigate', emphasis: 'subtle', direction: 'back' },
  /** To another page of the site, and back. */
  page: { cue: 'navigate', direction: 'forward' },
  'page-back': { cue: 'navigate', direction: 'back' },
  /** The files just added were read: all of them, some of them, none of them. */
  'files-read': { cue: 'success' },
  'files-partial': { cue: 'warning' },
  'files-failed': { cue: 'error' },
  /** The Wrapped is built and opens. */
  'wrapped-ready': { cue: 'ready', emphasis: 'strong' },
  'wrapped-failed': { cue: 'error' },
  /** The image went out, was saved, was copied; or none of that worked. */
  shared: { cue: 'success', emphasis: 'strong' },
  saved: { cue: 'success' },
  copied: { cue: 'success', emphasis: 'subtle' },
  failed: { cue: 'error' },
  /** The quiz's verdict. */
  right: { cue: 'success' },
  wrong: { cue: 'error', emphasis: 'subtle' },
} as const satisfies Record<string, CueSpec>

export type Job = keyof typeof JOBS

/** The attribute a control names its job with, when its semantics do not say it. */
export const SOUND = 'data-sound'

/** Spread on a control whose job its semantics do not say: `<button {...sound('primary')}>`. */
export function sound(job: Job): { [SOUND]: Job } {
  return { [SOUND]: job }
}

/** Spread on a control whose cue is played from code, when what it did is known: `<button {...silent}>`. */
export const silent = { [SOUND]: 'none' } as const

/** What the delegated rule reads off a control, before its click is handled. */
export interface Control {
  /** Its `data-sound`, if it has one. */
  named: string | null
  kind: 'button' | 'link' | 'checkbox' | 'radio' | 'other'
  /** `disabled` or `aria-disabled`. */
  disabled: boolean
  /** `aria-pressed`, `aria-expanded` and (`aria-`)`checked` as they stand before the click; null when absent. */
  pressed: boolean | null
  expanded: boolean | null
  checked: boolean | null
  /** Inside the kit's one-way group: an answer or a pick that is not taken back. */
  oneWay: boolean
}

export interface Played {
  job: Job
  direction?: 'forward' | 'back'
}

const isJob = (name: string): name is Job => Object.hasOwn(JOBS, name)
const way = (on: boolean): 'forward' | 'back' => (on ? 'back' : 'forward')

/**
 * The cue a pressed control gets, from what it says it is. A control is right
 * by default: a story or a page only names a job (`sound`) where the
 * semantics do not say it, or marks itself `silent` when code plays the cue
 * for what the press did. Nothing for a control that is disabled or that
 * cannot act: the chosen option, the card already in front.
 */
export function jobFor(control: Control): Played | null {
  if (control.disabled) return null
  if (control.named !== null) {
    if (!isJob(control.named)) return null
    const state = control.checked ?? control.pressed
    return control.named === 'switch' && state !== null ? { job: 'switch', direction: way(state) } : { job: control.named }
  }
  if (control.kind === 'checkbox') return { job: 'switch', direction: way(control.checked ?? false) }
  if (control.kind === 'radio') return control.checked ? null : { job: 'choose' }
  if (control.expanded !== null) return { job: control.expanded ? 'collapse' : 'expand' }
  if (control.pressed !== null) {
    if (control.oneWay) return control.pressed ? null : { job: 'choose' }
    return { job: 'switch', direction: way(control.pressed) }
  }
  return control.kind === 'button' ? { job: 'press' } : null
}
