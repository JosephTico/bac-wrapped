import { beforeEach, describe, expect, it, vi } from 'vitest'
import { JOBS, jobFor, type Control } from './cues'

const engine = vi.hoisted(() => ({ play: vi.fn(), setEnabled: vi.fn(), setTheme: vi.fn(), unlock: vi.fn(async () => true) }))
vi.mock('cuelume', () => engine)

const control = (facts: Partial<Control> = {}): Control => ({ named: null, kind: 'button', disabled: false, pressed: null, expanded: null, checked: null, oneWay: false, ...facts })

describe('the cue a pressed control gets', () => {
  it('is the quiet tap for a plain button, and nothing for a plain link', () => {
    expect(jobFor(control())).toEqual({ job: 'press' })
    expect(jobFor(control({ kind: 'link' }))).toBeNull()
  })

  it('is the job the control names, and nothing when it says code plays its cue', () => {
    expect(jobFor(control({ named: 'primary' }))).toEqual({ job: 'primary' })
    expect(jobFor(control({ named: 'page-back', kind: 'link' }))).toEqual({ job: 'page-back' })
    expect(jobFor(control({ named: 'none' }))).toBeNull()
  })

  it('opens what is folded and folds what is open, from the state before the press', () => {
    expect(jobFor(control({ expanded: false }))).toEqual({ job: 'expand' })
    expect(jobFor(control({ expanded: true }))).toEqual({ job: 'collapse' })
  })

  it('switches a board that turns over, a checkbox and a switch, with the way it goes', () => {
    expect(jobFor(control({ pressed: false }))).toEqual({ job: 'switch', direction: 'forward' })
    expect(jobFor(control({ pressed: true }))).toEqual({ job: 'switch', direction: 'back' })
    expect(jobFor(control({ kind: 'checkbox', checked: false }))).toEqual({ job: 'switch', direction: 'forward' })
    expect(jobFor(control({ kind: 'checkbox', checked: true }))).toEqual({ job: 'switch', direction: 'back' })
  })

  it('chooses an option once: the one already chosen, or already in front, says nothing', () => {
    expect(jobFor(control({ kind: 'radio', checked: false }))).toEqual({ job: 'choose' })
    expect(jobFor(control({ kind: 'radio', checked: true }))).toBeNull()
    expect(jobFor(control({ pressed: false, oneWay: true }))).toEqual({ job: 'choose' })
    expect(jobFor(control({ pressed: true, oneWay: true }))).toBeNull()
  })

  it('says nothing for a control that is disabled, whatever it is', () => {
    expect(jobFor(control({ disabled: true }))).toBeNull()
    expect(jobFor(control({ disabled: true, named: 'primary' }))).toBeNull()
    expect(jobFor(control({ disabled: true, kind: 'radio', checked: false }))).toBeNull()
  })
})

describe('the table of jobs', () => {
  it('keeps the frequent ones quiet and makes strong only the moments that matter', () => {
    const strong = Object.entries(JOBS).flatMap(([job, spec]) => ('emphasis' in spec && spec.emphasis === 'strong' ? [job] : []))
    expect(strong.sort()).toEqual(['drop', 'shared', 'start-over', 'wrapped-ready'])
    for (const job of ['next', 'previous', 'press', 'expand', 'collapse'] as const) expect(JOBS[job].emphasis).toBe('subtle')
  })

  it('turns the stories forward and back with the same cue', () => {
    expect(JOBS.next).toMatchObject({ cue: 'navigate', direction: 'forward' })
    expect(JOBS.previous).toMatchObject({ cue: 'navigate', direction: 'back' })
  })
})

describe('cue', () => {
  beforeEach(() => vi.resetModules())

  /** The module with the palette loaded, as after `startSound` on a page. */
  async function loaded() {
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
    const sound = await import('./index')
    sound.startSound()
    await vi.dynamicImportSettled()
    engine.play.mockClear()
    engine.unlock.mockClear()
    return sound
  }

  it('plays the cue of the job with its emphasis and direction', async () => {
    const { cue } = await loaded()
    cue('previous', { input: 'touch' })
    expect(engine.play).toHaveBeenCalledExactlyOnceWith('navigate', { emphasis: 'subtle', direction: 'back', input: 'touch' })
  })

  it('plays nothing while sound is off, and starts audio in the press that turns it back on', async () => {
    const { cue, setSound, soundOn } = await loaded()
    setSound(false)
    expect(engine.setEnabled).toHaveBeenLastCalledWith(false)
    cue('shared')
    cue('press')
    expect(engine.play).not.toHaveBeenCalled()
    expect(engine.unlock).not.toHaveBeenCalled()
    setSound(true)
    expect(soundOn()).toBe(true)
    expect(engine.setEnabled).toHaveBeenLastCalledWith(true)
    expect(engine.unlock).toHaveBeenCalledOnce()
    cue('shared')
    expect(engine.play).toHaveBeenCalledExactlyOnceWith('success', { emphasis: 'strong', direction: undefined, input: undefined })
  })
})
