import type { FileFailure, FileStatus, PipelineStep } from './pipeline-state'

export const FILE_FAILURE_MESSAGES: Record<FileFailure, string> = {
  'not-pdf': 'No es un PDF.',
  'password-protected': 'Tiene contraseña. Guardalo sin contraseña y subilo de nuevo.',
  unrecognized: 'No parece un estado de cuenta de BAC.',
  'no-text': 'Es un escaneo sin texto. Usá el PDF que BAC te manda por correo.',
  unreadable: 'No pudimos leerlo.',
}

export const FILE_STATE_LABELS: Record<Exclude<FileStatus['state'], 'failed'>, string> = {
  queued: 'En cola',
  reading: 'Leyendo…',
  done: 'Listo',
}

export const STEP_LABELS: Record<Exclude<PipelineStep, 'idle' | 'failed'>, string> = {
  reading: 'Leyendo tus estados de cuenta…',
  merchants: 'Reconociendo comercios…',
  building: 'Haciendo las cuentas…',
  narrating: 'Escribiendo tus historias…',
  done: 'Listo.',
}
