import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { AlertIcon, CloseIcon } from '../app/icons'
import type { AiReadStage } from '../domain/types'
import { sound } from '../sound'
import { formatMonthName } from '../format'
import { RETRY_MESSAGES, SLOW_READING_MS, aiReadNote, readingStatus, removedTogetherNote } from './compat'
import {
  COVERED_NOTE,
  FILE_ERROR_MESSAGES,
  MISSING_MOVEMENTS_NOTE,
  coveredElsewhere,
  listCautions,
  mayMissMovements,
  partlyRead,
  partlyReadNote,
  statementCautions,
  readingProgress,
  fromList,
  shownStatements,
  statementKey,
  type CompatReason,
  type FileEntry,
} from './files'
import {
  KIND_LABELS,
  alignsWithYear,
  buildCalendar,
  describeMonth,
  missingSentence,
  monthHead,
  monthTitle,
  productLine,
  statementLine,
  type CalendarMonth,
  type MonthFile,
} from './months'
import './statements.css'

/** Characters of a file name that stay visible when it is cut in the middle. */
const NAME_TAIL = 9

const DETAIL_ID = 'month-detail'
const cellId = (month: string) => `month-${month}`

interface StatementsProps {
  entries: readonly FileEntry[]
  onRemove(id: number): void
  /** Reads again, with AI, a file whose reading failed for a passing reason. */
  onRetry(id: number): void
}

/**
 * What has been loaded, as a timetable of the year: the months are columns,
 * the two kinds of statement are rows, and each cell holds one mark. A month
 * is its whole column, and opens to show its statements and remove a file.
 * Only what needs attention stays as a list: files being read with AI, files
 * that could not be used, and statements that may be incomplete.
 */
export function Statements({ entries, onRemove, onRetry }: StatementsProps) {
  const calendar = useMemo(() => buildCalendar(entries), [entries])
  const [openMonth, setOpenMonth] = useState<string | null>(null)
  const cells = calendar ? [...calendar.months, ...calendar.outside] : []
  const open = cells.find((cell) => cell.month === openMonth && canOpen(cell)) ?? null

  const progress = readingProgress(entries)
  const reading = progress.done < progress.total
  // A list counts once, whatever the months it covers: the person added one file.
  const total = entries.reduce((sum, entry) => sum + (entry.status !== 'read' ? 0 : fromList(entry) ? Math.min(1, shownStatements(entry).length) : shownStatements(entry).length), 0)
  const count = reading ? `Leyendo ${progress.done} de ${progress.total}…` : `${total} ${total === 1 ? 'estado' : 'estados'} de cuenta`

  const withAi = entries.filter((entry) => entry.status === 'ai-reading')
  const retries = entries.filter((entry) => entry.status === 'ai-retry')
  const failed = entries.filter((entry) => entry.status === 'error')
  const cautions = statementCautions(entries)
  // A list of transactions covers many months: what it needs looked at is said once, for the file.
  const lists = entries.flatMap((entry) => {
    const notes = listCautions(entry)
    return notes.length > 0 ? [{ entry, notes }] : []
  })
  // A list whose every movement other files already hold: read, and said once, so the file does not seem lost.
  const covered = entries.filter(coveredElsewhere)
  // A PDF with several statements, not all of them read: said once, for the file, wherever its statements fall.
  const partial = entries.flatMap((entry) => {
    const counts = partlyRead(entry)
    return counts ? [{ entry, counts }] : []
  })
  const lastError = failed.at(-1)

  /** Removing a file takes its row away: the focus goes back to the month, or to the picker when nothing is left. */
  function remove(id: number, month?: string) {
    onRemove(id)
    requestAnimationFrame(() => ((month && document.getElementById(cellId(month))) || document.querySelector<HTMLElement>('.drop-pick'))?.focus())
  }

  /** The months as columns. `aligned`: each goes under its own month of the year's table. */
  const columns = (months: readonly CalendarMonth[], aligned = false) => (
    <ul className="months" role="list" data-aligned={aligned || undefined}>
      {months.map((cell, index) => (
        <li key={cell.month} style={{ '--i': index, '--month': Number(cell.month.slice(5)) } as CSSProperties}>
          <MonthCell
            cell={cell}
            year={calendar!.year}
            open={open?.month === cell.month}
            onToggle={() => setOpenMonth(open?.month === cell.month ? null : cell.month)}
          />
        </li>
      ))}
    </ul>
  )

  return (
    <div className="files">
      {/* The table shows what is loaded, so the count is seen only while files are being read. It is always said. */}
      <p className={reading ? 'files-status' : 'files-status visually-hidden'} role="status">
        <span key={count}>{count}</span>
        {calendar && !reading && <span className="visually-hidden"> {missingSentence(calendar)}</span>}
        {lastError && (
          <span className="visually-hidden">
            {' '}
            {lastError.name}: {FILE_ERROR_MESSAGES[lastError.error!]}
          </span>
        )}
      </p>

      {calendar && (
        <>
          <div className="timetables">
            <div className="timetable">
              <h3 className="timetable-year">{calendar.year}</h3>
              <span className="row-name" data-kind="card">
                {KIND_LABELS['credit-card']}
              </span>
              <span className="row-name" data-kind="account">
                {KIND_LABELS['bank-account']}
              </span>
              {columns(calendar.months)}
            </div>
            {[false, true].map((counted) => {
              const months = calendar.outside.filter((cell) => cell.counted === counted)
              return (
                months.length > 0 && (
                  <div key={String(counted)} className="timetable" data-outside>
                    <p className="row-note">{counted ? `Solo cuentan sus movimientos de ${calendar.year}.` : 'No entran en tu Wrapped.'}</p>
                    {columns(months, alignsWithYear(months))}
                  </div>
                )
              )
            })}
          </div>
          {open && <MonthDetail cell={open} year={calendar.year} onRemove={(id) => remove(id, open.month)} />}
        </>
      )}

      {withAi.length + retries.length + failed.length + cautions.length + lists.length + covered.length + partial.length > 0 && (
        <ul className="files-list" role="list">
          {withAi.map((entry) => (
            <li key={entry.id} className="file" data-status="ai-reading">
              <FileName name={entry.name} />
              <span className="file-read" aria-live="polite">
                <span className="file-spinner" aria-hidden="true" />
                <span>
                  <ReadingStatus key={entry.stage ? 'reading' : 'waiting'} reason={entry.compat!.reason} stage={entry.stage} />
                </span>
              </span>
              <RemoveButton name={entry.name} label="Cancelar la lectura de" onClick={() => remove(entry.id)} />
            </li>
          ))}
          {retries.map((entry) => (
            <li key={entry.id} className="file" data-status="ai-retry">
              <FileName name={entry.name} />
              <span className="file-read">
                <AlertIcon />
                {RETRY_MESSAGES[entry.retry!]}
              </span>
              <button type="button" className="button button-quiet file-action" onClick={() => onRetry(entry.id)}>
                Reintentar
              </button>
              <RemoveButton name={entry.name} onClick={() => remove(entry.id)} />
            </li>
          ))}
          {failed.map((entry) => (
            <li key={entry.id} className="file" data-status="error">
              <FileName name={entry.name} />
              <span className="file-read">
                <AlertIcon />
                {FILE_ERROR_MESSAGES[entry.error!]}
              </span>
              <RemoveButton name={entry.name} onClick={() => remove(entry.id)} />
            </li>
          ))}
          {cautions.map(({ entry, statement }) => (
            <li key={statementKey(statement)} className="file" data-status="caution">
              <span className="file-name file-what">
                {statementLine(statement)} · {formatMonthName(statement.statementDate)} {statement.statementDate.slice(0, 4)}
              </span>
              <span className="file-read">{MISSING_MOVEMENTS_NOTE}</span>
              <RemoveButton name={entry.name} onClick={() => remove(entry.id)} />
            </li>
          ))}
          {lists.map(({ entry, notes }) => (
            <li key={entry.id} className="file" data-status="caution">
              <FileName name={entry.name} />
              <span className="file-read">{notes.join(' ')}</span>
              <RemoveButton name={entry.name} onClick={() => remove(entry.id)} />
            </li>
          ))}
          {covered.map((entry) => (
            <li key={entry.id} className="file" data-status="caution">
              <FileName name={entry.name} />
              <span className="file-read">{COVERED_NOTE}</span>
              <RemoveButton name={entry.name} onClick={() => remove(entry.id)} />
            </li>
          ))}
          {partial.map(({ entry, counts }) => (
            <li key={entry.id} className="file" data-status="caution">
              <FileName name={entry.name} />
              <span className="file-read">{partlyReadNote(counts)}</span>
              <RemoveButton name={entry.name} onClick={() => remove(entry.id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A month with nothing loaded and nothing expected has nothing to show. */
const canOpen = (cell: CalendarMonth) => cell.files.length > 0 || cell.missing.length > 0

function MonthCell({ cell, year, open, onToggle }: { cell: CalendarMonth; year: number; open: boolean; onToggle(): void }) {
  const label = describeMonth(cell, year)
  const head = monthHead(cell.month, year)
  const face = (
    <>
      <span className="month-head" aria-hidden="true">
        <span>
          {head.initial}
          <span className="month-rest">{head.rest}</span>
        </span>
        {head.year && <span className="month-year">{head.year}</span>}
      </span>
      {/* Keyed by state, so a mark that fills in is a new element and arrives. */}
      <span className="month-cell" data-kind="card" aria-hidden="true">
        <span key={cell.card} className="mark" data-state={cell.card} />
      </span>
      <span className="month-cell" data-kind="account" aria-hidden="true">
        <span key={cell.account} className="mark" data-state={cell.account} />
      </span>
    </>
  )
  if (!canOpen(cell)) {
    return (
      <div id={cellId(cell.month)} className="month" tabIndex={-1}>
        <span className="visually-hidden">{label}</span>
        {face}
      </div>
    )
  }
  return (
    <button
      type="button"
      id={cellId(cell.month)}
      className="month"
      data-loaded={cell.files.length > 0 || undefined}
      aria-label={label}
      aria-expanded={open}
      aria-controls={open ? DETAIL_ID : undefined}
      onClick={onToggle}
    >
      {face}
    </button>
  )
}

function MonthDetail({ cell, year, onRemove }: { cell: CalendarMonth; year: number; onRemove(id: number): void }) {
  const title = monthTitle(cell.month, year)
  return (
    <div id={DETAIL_ID} key={cell.month} className="month-detail" role="group" aria-label={title}>
      <p className="month-detail-title">{title}</p>
      <ul className="month-files" role="list">
        {cell.files.map((file) => (
          <li key={file.entryId} className="month-file">
            <div className="month-file-text">
              {file.statements.map((statement, index) => (
                // By position too: two months of lists may share kind, date and account.
                <p key={`${index} ${statementKey(statement)}`} className="month-statement">
                  {statementLine(statement)}
                  {!statement.readWithAi && mayMissMovements(statement) && <span className="month-note"> {MISSING_MOVEMENTS_NOTE}</span>}
                </p>
              ))}
              <FileName name={file.name} />
              <FileNotes file={file} />
            </div>
            <RemoveButton name={file.name} onClick={() => onRemove(file.entryId)} />
          </li>
        ))}
        {cell.missing.map((product) => (
          <li key={product.key} className="month-gap">
            <span className="mark" data-state="missing" aria-hidden="true" />
            Falta {productLine(product)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What a month's detail adds under a file's name: that it holds more than this month, and that the AI helped read it. */
function FileNotes({ file }: { file: MonthFile }) {
  const fromList = file.statements.some((statement) => statement.source === 'table')
  const together = removedTogetherNote({ total: file.total, months: file.months, fromList })
  return (
    <>
      {together && <p className="month-note">{together}</p>}
      {file.statements.some((statement) => statement.readWithAi) && (
        <p className="month-note">{aiReadNote(file.statements.some(mayMissMovements), fromList)}</p>
      )}
    </>
  )
}

/** Cut in the middle by CSS; the whole name stays in the DOM. */
function FileName({ name }: { name: string }) {
  const cut = name.length > NAME_TAIL * 2 ? name.length - NAME_TAIL : name.length
  return (
    <span className="file-name" title={name}>
      <span className="file-name-head">{name.slice(0, cut)}</span>
      {name.slice(cut)}
    </span>
  )
}

function RemoveButton({ name, label = 'Quitar', onClick }: { name: string; label?: string; onClick(): void }) {
  return (
    <button type="button" className="icon-button file-remove" aria-label={`${label} ${name}`} {...sound('remove')} onClick={onClick}>
      <CloseIcon />
    </button>
  )
}

/** What a row says while its file is read. Keyed by whether the reading has started, so the wait is counted from there. */
function ReadingStatus({ reason, stage }: { reason: CompatReason; stage: AiReadStage | undefined }) {
  const [slow, setSlow] = useState(false)
  const started = stage !== undefined
  useEffect(() => {
    if (!started) return
    const timer = setTimeout(() => setSlow(true), SLOW_READING_MS)
    return () => clearTimeout(timer)
  }, [started])
  return readingStatus(reason, stage, slow)
}
