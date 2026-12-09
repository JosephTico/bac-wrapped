import { useState, type CSSProperties } from 'react'
import { AlertIcon, CloseIcon } from '../app/icons'
import {
  FILE_ERROR_MESSAGES,
  MISSING_MOVEMENTS_NOTE,
  mayMissMovements,
  readAsLabel,
  statementKey,
  summarize,
  summaryLines,
  type FileEntry,
} from './files'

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
  const [statements, months] = lines.count.split(' · ')
  const lastError = entries.findLast((entry) => entry.status === 'error')

  return (
    <div className="files">
      <ul className="files-list">
        {entries.map((entry) => (
          <FileRow key={entry.id} entry={entry} onRemove={onRemove} />
        ))}
      </ul>
      <div className="files-summary" role="status">
        {summary.statements > 0 && (
          <p className="files-count">
            {/* Two halves that each stay whole: when the line is too long it breaks at the dot. */}
            <span key={statements}>{statements}</span> <span>· {months}</span>
          </p>
        )}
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
  const statements = entry.status === 'read' ? entry.statements! : []
  const readAs =
    entry.status === 'error'
      ? FILE_ERROR_MESSAGES[entry.error!]
      : entry.status !== 'read'
        ? 'Leyendo…'
        : statements.length === 1
          ? readAsLabel(statements[0])
          : `${statements.length} estados de cuenta`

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
      {/* One file, one statement: only a caution can follow. A consolidated file lists each statement it holds. */}
      {statements.length === 1 && mayMissMovements(statements[0]) && <p className="file-note">{MISSING_MOVEMENTS_NOTE}</p>}
      {statements.length > 1 && (
        <ul className="file-parts">
          {statements.map((statement) => (
            <li key={statementKey(statement)}>
              <span className="file-part">{readAsLabel(statement)}</span>
              {mayMissMovements(statement) && <span className="file-note">{MISSING_MOVEMENTS_NOTE}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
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
          {previous}
        </span>
      )}
      <span key={current} className="swap-in" data-swapped={previous !== null || undefined} onAnimationEnd={() => setPrevious(null)}>
        {current}
      </span>
    </span>
  )
}
