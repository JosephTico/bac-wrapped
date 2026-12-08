import { useState, type CSSProperties } from 'react'
import { AlertIcon, CloseIcon } from '../app/icons'
import { FILE_ERROR_MESSAGES, readAsLabel, summarize, summaryLines, type FileEntry } from './files'

/** Rows that enter together arrive one after another, up to this many steps. */
const MAX_STAGGER = 10

/** Characters of a file name that stay visible when it is cut in the middle. */
const NAME_TAIL = 9

interface FileListProps {
  entries: readonly FileEntry[]
  onRemove(id: number): void
}

export function FileList({ entries, onRemove }: FileListProps) {
  const summary = summarize(entries)
  const lines = summaryLines(summary)
  const lastError = entries.findLast((entry) => entry.status === 'error')

  return (
    <div className="files">
      <ul className="files-list" aria-label="Archivos">
        {entries.map((entry) => (
          <FileRow key={entry.id} entry={entry} onRemove={onRemove} />
        ))}
      </ul>
      <div className="files-summary" role="status">
        {summary.statements > 0 && <p className="files-count">{lines.count}</p>}
        {lines.missing && <p className="files-missing">{lines.missing}</p>}
        {lastError && (
          <p className="visually-hidden">
            {lastError.name}: {FILE_ERROR_MESSAGES[lastError.error!]}
          </p>
        )}
      </div>
    </div>
  )
}

function FileRow({ entry, onRemove }: { entry: FileEntry; onRemove(id: number): void }) {
  const cut = entry.name.length > NAME_TAIL * 2 ? entry.name.length - NAME_TAIL : entry.name.length
  const readAs =
    entry.status === 'error' ? FILE_ERROR_MESSAGES[entry.error!] : entry.status === 'read' ? readAsLabel(entry.statement!) : 'Leyendo…'

  return (
    <li className="file" data-status={entry.status} style={{ '--order': Math.min(entry.order, MAX_STAGGER) } as CSSProperties}>
      <div className="file-row">
        {/* Cut in the middle by CSS; the whole name stays in the DOM. */}
        <span className="file-name" title={entry.name}>
          <span className="file-name-head">{entry.name.slice(0, cut)}</span>
          {entry.name.slice(cut)}
        </span>
        <span className="file-read">
          {entry.status === 'error' && <AlertIcon />}
          <SwapText text={readAs} />
        </span>
        <button type="button" className="icon-button file-remove" aria-label={`Quitar ${entry.name}`} onClick={() => onRemove(entry.id)}>
          <CloseIcon />
        </button>
      </div>
    </li>
  )
}

/**
 * Overpass draws `·` with no advance, so it lands on the space after it.
 * The separator is set in the mono face, where it has its own cell.
 */
function withSeparator(text: string) {
  const [product, month] = text.split(' · ')
  if (month === undefined) return text
  return (
    <>
      {product} <span className="file-separator">·</span> {month}
    </>
  )
}

/** Text that changes in place: the old line leaves upward, the new one comes up from below. */
function SwapText({ text }: { text: string }) {
  const [current, setCurrent] = useState(text)
  const [previous, setPrevious] = useState<string | null>(null)
  if (text !== current) {
    setPrevious(current)
    setCurrent(text)
  }
  return (
    <span className="swap">
      {previous !== null && (
        <span key={previous} className="swap-out" aria-hidden="true">
          {withSeparator(previous)}
        </span>
      )}
      <span key={current} className="swap-in" data-swapped={previous !== null || undefined} onAnimationEnd={() => setPrevious(null)}>
        {withSeparator(current)}
      </span>
    </span>
  )
}
