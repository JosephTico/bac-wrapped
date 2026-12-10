/**
 * Text exports: the bytes decoded to text, and delimited text split into
 * rows of cells. No library.
 */

/**
 * The text of an export: UTF-8 or UTF-16 by their byte order marks, UTF-16
 * without a mark by the NUL beside each ASCII character, then UTF-8 when the
 * bytes are valid UTF-8 and Windows-1252 (Latin-1 with `€`, `‘`) otherwise.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3))
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  const probe = bytes.subarray(0, 4096)
  let evenNul = 0
  let oddNul = 0
  for (let index = 0; index < probe.length; index++) {
    if (probe[index] === 0) {
      if (index % 2 === 0) evenNul++
      else oddNul++
    }
  }
  if (oddNul > probe.length / 4) return new TextDecoder('utf-16le').decode(bytes)
  if (evenNul > probe.length / 4) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

const DELIMITERS = [',', ';', '\t', '|'] as const

/**
 * Delimited text as rows of trimmed cells. The delimiter is the one that
 * splits the most lines into the same number of cells (more than one); an
 * Excel `sep=;` first line names it and is dropped. Quoted cells may hold the
 * delimiter, doubled quotes and line breaks; Excel's `="0012"` keeps its text.
 * Blank lines stay as empty rows, so row numbers match the file's lines;
 * trailing blank lines are dropped.
 */
export function parseDelimited(input: string): string[][] {
  let text = input.replace(/^\uFEFF/, '')
  const hint = /^"?sep=(.)"?\r?\n/i.exec(text)
  if (hint) text = text.slice(hint[0].length)
  const delimiter = hint?.[1] ?? chooseDelimiter(text)
  const rows = splitRows(text, delimiter)
  while (rows.length > 0 && rows[rows.length - 1].every((cell) => cell === '')) rows.pop()
  return rows.map((row) => (row.every((cell) => cell === '') ? [] : row))
}

function chooseDelimiter(text: string): string {
  const sample = splitRows(text.slice(0, 20_000), '\n').slice(0, 60).map((row) => row[0])
  let best: { delimiter: string; lines: number; cells: number } = { delimiter: ',', lines: 0, cells: 0 }
  for (const delimiter of DELIMITERS) {
    const counts = new Map<number, number>()
    for (const line of sample) {
      const cells = splitRows(line, delimiter)[0]?.length ?? 0
      if (cells > 1) counts.set(cells, (counts.get(cells) ?? 0) + 1)
    }
    for (const [cells, lines] of counts) {
      if (lines > best.lines || (lines === best.lines && cells > best.cells)) best = { delimiter, lines, cells }
    }
  }
  return best.delimiter
}

/**
 * Splits on the delimiter outside quotes and on line breaks outside quotes.
 * With `\n` as the delimiter every line is one cell, quotes kept, which is
 * how `chooseDelimiter` gets whole lines without breaking a quoted line break.
 */
function splitRows(text: string, delimiter: string): string[][] {
  const lines = delimiter === '\n'
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const endCell = () => {
    row.push(lines ? cell : cell.trim())
    cell = ''
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += lines ? '""' : '"'
        index++
      } else if (char === '"') {
        quoted = false
        if (lines) cell += char
      } else cell += char
    } else if (char === '"' && (lines ? cell === '' || /[,;\t|=]\s*$/.test(cell) : /^\s*=?\s*$/.test(cell))) {
      // A quote opens a quoted cell only at its start (Excel's `="0012"` too, its `=` dropped).
      quoted = true
      cell = lines ? cell + char : ''
    } else if (char === '\r' && text[index + 1] === '\n') {
      continue
    } else if (char === '\n' || char === '\r') {
      endCell()
      rows.push(row)
      row = []
    } else if (!lines && char === delimiter) {
      endCell()
    } else cell += char
  }
  if (cell !== '' || row.length > 0) {
    endCell()
    rows.push(row)
  }
  return rows
}
