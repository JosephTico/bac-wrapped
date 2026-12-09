import { RouteLink } from '../app/RouteLink'

interface PrivacyNoteProps {
  /** Personalisation with AI is on: the person's choice, or forced by a statement read with AI. */
  on: boolean
  onChange(on: boolean): void
  /** A statement read with AI is loaded: personalisation stays on, and the way to turn it off gives way to a line saying so. */
  locked: boolean
}

/**
 * The fine print above the start button: personalisation with AI, the way to
 * turn it off, and a link to the privacy policy, which holds what is sent.
 * Which files leave the device is said once, in the drop area.
 */
export function PrivacyNote({ on, onChange, locked }: PrivacyNoteProps) {
  return (
    <div className="privacy" role="group" aria-label="Personalización" aria-live="polite">
      {/* Keyed by state, so the line that says personalisation stays on is a new element and lands. */}
      <p key={locked ? 'locked' : 'free'} className="privacy-line" data-locked={locked ? '' : undefined}>
        {on || locked ? 'La IA personaliza tu historia.' : 'Tu historia no se personaliza con IA.'}{' '}
        {locked ? (
          'Queda encendida mientras haya archivos leídos con IA.'
        ) : (
          <button type="button" className="privacy-toggle" onClick={() => onChange(!on)}>
            {on ? 'No personalizar' : 'Personalizar con IA'}
          </button>
        )}{' '}
        <RouteLink to="privacy" className="privacy-more" aria-label="Detalles sobre tus datos">
          Detalles
        </RouteLink>
      </p>
    </div>
  )
}
