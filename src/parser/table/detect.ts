/**
 * Tells a list of transactions (CSV, a text export, or a spreadsheet) from
 * the files the page already reads, by name and first bytes only. This module
 * sits on the page's entry path: it imports no library.
 */

/** Names bank sites give their exports. `.xls` is often HTML or text underneath. */
const TABLE_NAME = /\.(csv|tsv|txt|xlsx|xlsm|xls|ods)$/i
const SPREADSHEET_NAME = /\.(xlsx|xlsm|xls|ods)$/i
const TABLE_MIME = /^(text\/(csv|tab-separated-values|plain)|application\/(vnd\.ms-excel|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|vnd\.oasis\.opendocument\.spreadsheet|csv))$/i

const ZIP = [0x50, 0x4b, 0x03, 0x04]
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

const startsWith = (bytes: Uint8Array, magic: readonly number[]) => magic.every((byte, index) => bytes[index] === byte)

/**
 * True for a file `readTable` should read: a workbook (`.xlsx`, `.ods`, the
 * old binary `.xls`) or text (CSV, tab-separated, or an HTML table saved as
 * `.xls`) named or typed as a list. A PDF or an image never is, whatever its name.
 * `head` is the file's first bytes; 512 are enough.
 */
export function isTableFile(file: File, head: ArrayBuffer): boolean {
  const bytes = new Uint8Array(head, 0, Math.min(head.byteLength, 1024))
  const named = TABLE_NAME.test(file.name) || TABLE_MIME.test(file.type)
  if (!named) return false
  if (startsWith(bytes, ZIP) || startsWith(bytes, OLE)) return SPREADSHEET_NAME.test(file.name) || /excel|spreadsheet/i.test(file.type)
  return looksLikeText(bytes)
}

/** UTF-16 with a byte order mark, or bytes with no NUL and no PDF or image header. */
function looksLikeText(bytes: Uint8Array): boolean {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return true
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 8))
  if (/%PDF-/.test(new TextDecoder('latin1').decode(bytes)) || /^(\xFF\xD8\xFF|\x89PNG|RIFF|GIF8)/.test(start)) return false
  // UTF-16 without a mark puts a NUL beside every ASCII character.
  let nul = 0
  for (const byte of bytes) if (byte === 0) nul += 1
  return nul === 0 || nul >= bytes.length / 3
}
