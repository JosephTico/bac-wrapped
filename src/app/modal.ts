import { useEffect, type RefObject } from 'react'

/** Whether the person's last act was a key press: what opened a dialog decides where its focus rests. */
let byKey = false
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', () => void (byKey = true), { capture: true, passive: true })
  document.addEventListener('pointerdown', () => void (byKey = false), { capture: true, passive: true })
}

/**
 * Opens a modal dialog and places its focus.
 *
 * Opened with a key, the focus goes where the browser puts it: on the dialog's
 * first control, ring and all. Opened with a finger or a mouse it rests on
 * `landing`, a part of the dialog that is not a control. A press on a button
 * focuses nothing in Safari, so the focus a script then gives is taken for the
 * keyboard's and drawn with its ring: on a sheet's main button that reads as a
 * border it does not have.
 *
 * The landing can take the focus only while it is meant to: the browser gives
 * the focus to the first thing in the dialog that can take it, control or not.
 */
export function openModal(dialog: HTMLDialogElement, landing: HTMLElement | null): void {
  if (byKey) landing?.removeAttribute('tabindex')
  else landing?.setAttribute('tabindex', '-1')
  dialog.showModal()
  if (!byKey) landing?.focus({ preventScroll: true })
}
/**
 * A press outside a modal dialog closes it, in browsers without `closedby`
 * (the attribute does it everywhere else). The backdrop belongs to the dialog,
 * so the press arrives on it with a point outside its box.
 *
 * The press must start outside and end outside: one that starts inside, as a
 * text selection dragged past the edge, is not a wish to leave. And it closes on
 * the click, not on the release: closed any sooner, a phone gives the click to
 * whatever was under the backdrop.
 */
export function useLightDismiss(ref: RefObject<HTMLDialogElement | null>): void {
  useEffect(() => {
    const dialog = ref.current
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return
    const outside = (event: MouseEvent) => {
      const box = dialog.getBoundingClientRect()
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
    }
    let pressedOutside = false
    const onDown = (event: PointerEvent) => void (pressedOutside = outside(event))
    const onClick = (event: MouseEvent) => {
      if (pressedOutside && outside(event)) dialog.close()
      pressedOutside = false
    }
    dialog.addEventListener('pointerdown', onDown)
    dialog.addEventListener('click', onClick)
    return () => {
      dialog.removeEventListener('pointerdown', onDown)
      dialog.removeEventListener('click', onClick)
    }
  }, [ref])
}
