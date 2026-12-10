import { useEffect, useRef } from 'react'
import { CloseIcon, FileIcon, LockIcon, SendIcon } from '../app/icons'
import { openModal, useLightDismiss } from '../app/modal'
import { RouteLink } from '../app/RouteLink'
import { cue, silent } from '../sound'
import { SOURCE_URL } from '../site'
import { AI_HELD_NOTE } from './compat'
import './privacy-dialog.css'

interface PrivacyDialogProps {
  open: boolean
  /** Personalisation with AI: the person's choice. */
  ai: boolean
  onAiChange(ai: boolean): void
  /** A statement read with AI is loaded: personalisation stays on while it is, and the switch cannot be moved. */
  locked: boolean
  onClose(): void
}

/**
 * What happens to the person's data, in three points: what stays on the
 * device, what personalisation with AI processes (with the switch that turns
 * it off), and what happens to a file the app cannot read by itself. The
 * privacy policy holds the rest.
 *
 * A native modal `<dialog>`, as the share sheet is: `Esc`, the back gesture, a
 * press outside and its button close it, and the focus returns to what opened it.
 */
export function PrivacyDialog({ open, ai, onAiChange, locked, onClose }: PrivacyDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  useLightDismiss(dialog)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) openModal(element, body.current)
    else if (!open && element.open) element.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      className="privacy-dialog"
      aria-labelledby="privacy-dialog-title"
      onClose={() => {
        // Its button, Esc, the back gesture or a press outside: one cue for all of them.
        cue('sheet-close')
        onClose()
      }}
      // A press outside closes it: `closedby` where the browser has it, `useLightDismiss` elsewhere.
      {...{ closedby: 'any' }}
    >
      {/* Where the focus rests when a finger or a mouse opens it: see `openModal`. */}
      <div ref={body} className="privacy-dialog-body">
        {/* First in the dialog, so it takes the focus when a key opens it: nothing in here asks to be answered. */}
        <form method="dialog" className="privacy-dialog-close">
          <button type="submit" aria-label="Cerrar" {...silent}>
            <CloseIcon />
          </button>
        </form>

        <Drawing />
        <h2 id="privacy-dialog-title" className="privacy-dialog-title">
          Qué pasa con tus datos
        </h2>

        {/* `role`: a list without markers of its own is not announced as one by every screen reader. */}
        <ul className="privacy-points" role="list">
          <li className="privacy-point" data-kind="device">
            <span className="privacy-point-icon">
              <LockIcon />
            </span>
            <h3>En tu dispositivo</h3>
            <p>
              Tus números de cuenta, montos exactos, nombre u otros datos personales se procesan localmente y no se envían a ningún servidor.
            </p>
          </li>
          <li className="privacy-point">
            <span className="privacy-point-icon">
              <SendIcon />
            </span>
            <h3>Personalización</h3>
            <p>
              Para personalizar tu historia, incluyendo categorizar los comercios por tipo, se procesan con IA solo nombres de comercios,
              porcentajes aproximados y notas de SINPE.
            </p>
            <div className="privacy-choice">
              <label className="privacy-switch">
                <span>Personalizar con IA</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={ai || locked}
                  disabled={locked}
                  aria-describedby={locked ? 'privacy-kept privacy-held' : 'privacy-kept'}
                  onChange={(event) => onAiChange(event.currentTarget.checked)}
                />
              </label>
              <p id="privacy-kept" className="privacy-kept">
                No se almacenan los datos ni se utilizan para entrenar un modelo.
              </p>
              {locked && (
                <p id="privacy-held" className="privacy-held">
                  {AI_HELD_NOTE}
                </p>
              )}
            </div>
          </li>
          <li className="privacy-point">
            <span className="privacy-point-icon">
              <FileIcon />
            </span>
            <h3>Otros archivos</h3>
            <p>
              En caso de subir un archivo de un banco no soportado o una lista de transacciones en Excel/CSV, se utilizará IA para extraer
              la información, la cual no se almacenará.
            </p>
          </li>
        </ul>

        <p className="privacy-dialog-links">
          <RouteLink to="privacy">Política de privacidad</RouteLink>
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
            Código fuente
            <SendIcon />
            <span className="visually-hidden"> (se abre en otra pestaña)</span>
          </a>
        </p>
      </div>
    </dialog>
  )
}

/**
 * A statement, the phone that reads it, and a lock over both: what is read
 * stays there. Flat shapes in the board's ink, the lock in the accent. A
 * picture for the eye only: the text beside it says everything.
 */
function Drawing() {
  return (
    <svg className="privacy-art" viewBox="0 0 208 120" aria-hidden="true" focusable="false">
      <rect className="art-ground" x="0" y="22" width="208" height="76" rx="22" />
      {/* The statement, behind and to the start side. */}
      <g transform="rotate(-9 62 62)">
        <rect className="art-edge" x="38" y="28" width="50" height="66" rx="7" />
        <rect className="art-ink" x="46" y="38" width="22" height="6" rx="3" />
        <rect className="art-soft" x="46" y="52" width="34" height="4" rx="2" />
        <rect className="art-soft" x="46" y="62" width="28" height="4" rx="2" />
        <rect className="art-soft" x="46" y="72" width="32" height="4" rx="2" />
      </g>
      {/* The phone, with a story on its screen. */}
      <rect className="art-ink" x="78" y="6" width="60" height="108" rx="13" />
      <rect className="art-paper" x="84" y="16" width="48" height="84" rx="6" />
      <rect className="art-ink" x="91" y="25" width="26" height="6" rx="3" />
      <rect className="art-soft" x="91" y="36" width="18" height="4" rx="2" />
      <rect className="art-soft" x="91" y="72" width="7" height="20" rx="2" />
      <rect className="art-soft" x="101" y="60" width="7" height="32" rx="2" />
      <rect className="art-soft" x="111" y="66" width="7" height="26" rx="2" />
      <rect className="art-ink" x="121" y="52" width="7" height="40" rx="2" />
      {/* The lock. */}
      <path className="art-rim" d="M136 74V63a14 14 0 0 1 28 0v11h6v34h-40V74z" />
      <path className="art-shackle" d="M137 76V63a13 13 0 0 1 26 0v13" />
      <rect className="art-lock" x="127" y="72" width="46" height="36" rx="9" />
      <circle className="art-ink" cx="150" cy="86" r="5" />
      <rect className="art-ink" x="148" y="87" width="4" height="11" rx="2" />
    </svg>
  )
}
