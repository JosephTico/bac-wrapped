/**
 * Reading with AI (compatibility mode): what the page says while a file no
 * parser reads is with the AI, and afterwards. The privacy dialog states once
 * what is sent, so a row only says why its file goes there and how far along
 * it is. Nothing here sends anything.
 */

import type { AiReadStage } from '../domain/types'
import type { AiRetry, CompatReason } from './files'

/** Why the file is read with AI. A PDF no parser knows is a format, not a bank: a listed bank has products without a parser too. */
export const COMPAT_WHY: Record<CompatReason, string> = {
  'unknown-bank': 'Este formato se lee con IA.',
  scan: 'Los PDF escaneados se leen con IA.',
  image: 'Las fotos se leen con IA.',
}

/** A short statement is read in a few seconds, so the row says how long it may take only once it has taken this long. */
export const SLOW_READING_MS = 8000

/**
 * What a row adds to its reason while its file is read. The spinner and the
 * count in the placard's head already say that it is being read, so the row
 * speaks only when there is something else to say: that other files go first
 * (no `stage`), that it is taking long, or that it is being read again.
 */
export function readingStatus(stage: AiReadStage | undefined, slow: boolean): string {
  if (!stage) return 'En fila…'
  if (stage === 'second-reading') return 'La primera lectura no cuadró. Leyendo otra vez…'
  return slow ? 'Puede tardar hasta un minuto.' : ''
}

/** A reading that failed and can be tried again. */
export const RETRY_MESSAGES: Record<AiRetry, string> = {
  'rate-limited': 'Hay demasiadas lecturas por ahora. Probá en un minuto.',
  unavailable: 'No se pudo leer con IA.',
}

/**
 * On a file the AI read, in its month's detail. When its totals did not come
 * out, the list of statements that need attention already says so.
 */
export const aiReadNote = (mayMissMovements: boolean) => (mayMissMovements ? 'Leído con IA.' : 'Leído con IA. Puede tener algún movimiento mal.')

/** Beside the start button while readings are under way or queued. */
export const waitingToStart = (count: number) => `Falta terminar de leer ${count === 1 ? '1 archivo' : `${count} archivos`}.`

/** Under the privacy dialog's switch, and above the start button when the person had turned personalisation off. */
export const AI_HELD_NOTE = 'La personalización queda activada mientras haya un archivo leído con IA.'
