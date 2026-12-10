/**
 * Reading with AI (compatibility mode): what the page says while a file no
 * parser reads is with the AI, and afterwards. The privacy dialog states once
 * what is sent and why, so a row only says how far along its file is, in
 * plain words. Nothing here sends anything.
 */

import type { AiReadStage } from '../domain/types'
import type { AiRetry, CompatReason } from './files'

/** What a row says while its file is read: a photo is a photo, anything else is a file. */
const ANALYSING: Record<CompatReason, string> = {
  'unknown-bank': 'Analizando archivo…',
  scan: 'Analizando archivo…',
  image: 'Analizando foto…',
  list: 'Analizando archivo…',
}

/** A short statement is read in a few seconds, so the row says how long it may take only once it has taken this long. */
export const SLOW_READING_MS = 8000

/**
 * What a row says while its file is read: that other files go first (no
 * `stage`), that it is being read, with how long it may take once it is
 * taking long, or that it is being read again.
 */
export function readingStatus(reason: CompatReason, stage: AiReadStage | undefined, slow: boolean): string {
  if (!stage) return 'En fila…'
  if (stage === 'second-reading') return 'La primera lectura no cuadró. Analizando otra vez…'
  return slow ? `${ANALYSING[reason]} Puede tardar hasta un minuto.` : ANALYSING[reason]
}

/** A reading that failed and can be tried again. */
export const RETRY_MESSAGES: Record<AiRetry, string> = {
  'rate-limited': 'Hay demasiadas lecturas por ahora. Probá en un minuto.',
  unavailable: 'No se pudo analizar.',
}

/**
 * On a file the AI read, in its month's detail. When its totals did not come
 * out, the list of statements that need attention already says so.
 *
 * A list of transactions is read on the device with the columns the AI
 * pointed out, so its rows are what the file says; what the reading can get
 * wrong is the kind of a movement.
 */
export function aiReadNote(mayMissMovements: boolean, fromList: boolean): string {
  if (mayMissMovements) return 'Leído con IA.'
  return fromList ? 'Leído con IA. Algún movimiento puede quedar mal clasificado.' : 'Leído con IA. Puede tener algún movimiento mal.'
}

/** In a month's detail, on a file whose statements fall in other months too: removing it removes them all. */
export function removedTogetherNote({ total, months, fromList }: { total: number; months: number; fromList: boolean }): string | null {
  if (fromList) return months > 1 ? `Esta lista cubre ${months} meses. Se quitan juntos.` : null
  return total > 1 ? `Este PDF trae ${total} estados de cuenta. Se quitan juntos.` : null
}

/** Beside the start button while readings are under way or queued. */
export const waitingToStart = (count: number) => `Falta terminar de leer ${count === 1 ? '1 archivo' : `${count} archivos`}.`

/** Under the privacy dialog's switch, and above the start button when the person had turned personalisation off. */
export const AI_HELD_NOTE = 'La personalización queda activada mientras haya un archivo leído con IA.'
