import { LockIcon, SendIcon } from '../app/icons'

interface PrivacyNoteProps {
  /** Personalisation with AI is on. */
  on: boolean
  onChange(on: boolean): void
}

/**
 * The fine print by the start button: what stays on the device, what the two
 * AI calls carry (merchant descriptors with their place, the digest's
 * aggregates, SINPE memos), and the way to send nothing.
 */
export function PrivacyNote({ on, onChange }: PrivacyNoteProps) {
  return (
    <div className="privacy" role="group" aria-label="Privacidad" aria-live="polite">
      {on ? (
        <>
          <p className="privacy-line">
            <LockIcon />
            <span>Tu nombre, tus cuentas y tus tarjetas no salen de este dispositivo.</span>
          </p>
          <p className="privacy-line">
            <SendIcon />
            <span>
              Para personalizar tu historia con IA se envían solo nombres de comercios, totales y notas de SINPE.{' '}
              <button type="button" className="privacy-toggle" onClick={() => onChange(false)}>
                No personalizar
              </button>
            </span>
          </p>
        </>
      ) : (
        <p className="privacy-line">
          <LockIcon />
          <span>
            Nada sale de este dispositivo.{' '}
            <button type="button" className="privacy-toggle" onClick={() => onChange(true)}>
              Personalizar con IA
            </button>
          </span>
        </p>
      )}
    </div>
  )
}
