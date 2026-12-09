import { cue, setSound, useSound } from './index'
import { silent } from './cues'
import './sound.css'

/**
 * The way to turn sound off and on again: a speaker, with its waves while it
 * is on and a cross while it is off. `aria-pressed` says which. It takes the
 * look of the buttons it sits with through `className`.
 */
export function SoundToggle({ className }: { className?: string }) {
  const on = useSound()
  return (
    <button
      type="button"
      className={className ? `sound-toggle ${className}` : 'sound-toggle'}
      aria-label="Sonido"
      aria-pressed={on}
      {...silent}
      onClick={() => {
        setSound(!on)
        // Turned on, it answers with the switch's own cue, inside the press that started audio. Turned off, it is silent at once.
        if (!on) cue('switch', { direction: 'forward' })
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" />
        {on ? <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
    </button>
  )
}
