import { LockIcon, SendIcon } from '../app/icons'

interface PrivacyNoteProps {
  /** Personalisation with AI is on. */
  on: boolean
  onChange(on: boolean): void
}

/**
 * The fine print by the start button: what never leaves the device, what the
 * two AI calls carry (merchant descriptors with their place; a digest of
 * shares, count bands and names, with no amount and no exact count; SINPE
 * memos), that none of it is kept, and the way to send nothing.
 *
 * "Nada tuyo" is deliberate: the Worker keeps a cache of what each merchant
 * descriptor is (by hash, tied to nobody), and nothing about the person.
 */
export function PrivacyNote({ on, onChange }: PrivacyNoteProps) {
  return (
    <div className="privacy" role="group" aria-label="Privacidad" aria-live="polite">
      {on ? (
        <>
          <p className="privacy-line">
            <LockIcon />
            <span>
              Tus PDF, tu nombre, tus números de tarjeta y de cuenta y tus montos exactos{' '}
              <strong>no salen de este dispositivo</strong>: se procesan aquí y no se guardan.
            </span>
          </p>
          <p className="privacy-line">
            <SendIcon />
            <span>
              Para personalizar tu historia con IA se envían solo nombres de comercios y su lugar, porcentajes, rangos aproximados y notas
              de SINPE. Tampoco se guarda nada tuyo.{' '}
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
            <strong>Nada sale de este dispositivo</strong> ni se guarda.{' '}
            <button type="button" className="privacy-toggle" onClick={() => onChange(true)}>
              Personalizar con IA
            </button>
          </span>
        </p>
      )}
    </div>
  )
}
