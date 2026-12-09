import { SendIcon } from '../app/icons'
import { cue, silent } from '../sound'

interface PrivacyNoteProps {
  /** Personalisation with AI is on: the person's choice, or forced by a statement read with AI. */
  on: boolean
  onChange(on: boolean): void
  /** A statement read with AI is loaded: personalisation stays on, so the way to turn it off is not offered. */
  locked: boolean
}

/**
 * The fine print above the start button: what personalisation with AI
 * processes, what stays on the device, what happens to a file of a bank the
 * app does not read, and the way to turn personalisation off. The privacy
 * policy, linked from the footer, holds the rest.
 */
export function PrivacyNote({ on, onChange, locked }: PrivacyNoteProps) {
  return (
    <div className="privacy" role="group" aria-label="Personalización" aria-live="polite">
      {/* Keyed by state, so the line is a new element and lands when a file read with AI switches personalisation on. */}
      <p key={locked ? 'locked' : 'free'} className="privacy-line" data-locked={locked ? '' : undefined}>
        <SendIcon />
        <span>
          {on || locked
            ? 'Para personalizar tu historia se procesan con IA solo nombres de comercios, porcentajes aproximados y notas de SINPE. Tus números de cuenta, montos exactos o cualquier otra información se procesan localmente y no se envían a ningún servidor.'
            : 'Tu historia no se personaliza con IA.'}{' '}
          En caso de subir un archivo de un banco no soportado, se utilizará IA para extraer la información, la cual no se almacenará.
          {!locked && (
            <>
              {' '}
              <button
                type="button"
                className="privacy-toggle"
                // A switch that says its state in words: the cue for which way it went is played here.
                {...silent}
                onClick={() => {
                  cue('switch', { direction: on ? 'back' : 'forward' })
                  onChange(!on)
                }}
              >
                {on ? 'No personalizar' : 'Personalizar con IA'}
              </button>
            </>
          )}
        </span>
      </p>
    </div>
  )
}
