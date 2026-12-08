/**
 * SINPE Móvil descriptions: which part of one a person actually wrote. Shared
 * by the parser, which cleans `Transaction.detail`, and the insights engine.
 */

/** Lowercase ASCII words: `Transferencia_SINPÉ` → `transferencia sinpe`. */
export function normaliseMemo(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * A default text the bank or the paying app puts at the start of a memo, in
 * any spelling and cut at any length, with the separator after it:
 * `Transferencia SINPE Movil` (`Transferencia SIN`, `Transferencia SINPE M`),
 * `SINPE MOVIL`, `SINPEMOVIL`, `SINPE-Móvil`, `SINPE` and `Sin descripción`.
 * A fragment only counts when a separator or the end follows it, so
 * `Transferencia Sara` and `Sinpecito` stay as written.
 */
const LEADING_DEFAULT =
  /^\s*(?:transferencia[\s_]+s(?:i(?:n(?:p(?:e(?:[\s_-]*m(?:[oó](?:v(?:i(?:l)?)?)?)?)?)?)?)?)?|sinpe(?:[\s_-]*m(?:[oó](?:v(?:i(?:l)?)?)?)?)?|sin[\s_]+d(?:e(?:s(?:c(?:r(?:i(?:p(?:c(?:i(?:[oó](?:n)?)?)?)?)?)?)?)?)?)?)(?=$|[\s_\-:/.,;|*]+)[\s_\-:/.,;|*]*/i

/** Whole memos that are a default too: bare words the bank or the app fill in. */
const FILLED_IN_WORDS = /^(?:pago|envio|deposito|transf|transferencia|traspaso|n a|na)$/

/** The memo with every leading default removed: `Transferencia SINPE - Pizza` → `Pizza`. */
export function stripDefault(text: string): string {
  let rest = text.trim()
  for (let previous = ''; previous !== rest; ) {
    previous = rest
    rest = rest.replace(LEADING_DEFAULT, '').trim()
  }
  return rest
}

/** True when the memo holds nothing a person wrote: blank, a default, or a default with nothing after it. */
export function isDefaultMemo(text: string): boolean {
  const norm = normaliseMemo(stripDefault(text))
  return !norm || FILLED_IN_WORDS.test(norm)
}

/** What the person wrote, without any leading default; undefined when nothing is left. */
export function writtenMemo(detail: string | undefined): string | undefined {
  const rest = detail ? stripDefault(detail) : ''
  return rest && !isDefaultMemo(rest) ? rest : undefined
}
