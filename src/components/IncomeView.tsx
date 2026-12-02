import { memo, useCallback, useMemo, useState } from 'react'
import {
  formatLocalDate,
  formatMonth,
  monthKey,
  sumAmounts,
  todayLocal,
  type IncomeRow,
  type TitheLine,
  type TitheSummary,
} from '../lib/finance'
import { formatMoney } from '../lib/time'
import type { IncomeEntryInput } from '../store'
import type { IncomeSource } from '../types'

export type SourceSummary = {
  id: string
  name: string
  fromHours: boolean
}

type IncomeViewProps = {
  year: number
  rows: IncomeRow[]
  sources: SourceSummary[]
  tithe: TitheSummary
  /** Saves an entry; `newSourceName` creates a source first. Throws on invalid input. */
  onSaveEntry: (id: string | null, input: IncomeEntryInput, newSourceName?: string) => void
  onDeleteEntry: (id: string) => void
  onRenameSource: (id: string, name: string) => void
  onDeleteSource: (id: string) => void
  onAddSource: (name: string) => IncomeSource
  onExport: (rows: IncomeRow[]) => void
  onImport: () => void
  onOpenHours: () => void
}

const NEW_SOURCE = '__new'

type Draft = {
  sourceId: string
  newSourceName: string
  date: string
  amountText: string
  note: string
  titheExempt: boolean
}

const STATUS_LABEL = {
  tithed: 'Tithed',
  partial: 'Partly tithed',
  owed: 'To tithe',
  exempt: 'Exempt',
} as const

export function IncomeView({
  year,
  rows,
  sources,
  tithe,
  onSaveEntry,
  onDeleteEntry,
  onRenameSource,
  onDeleteSource,
  onAddSource,
  onExport,
  onImport,
  onOpenHours,
}: IncomeViewProps) {
  const [filterSource, setFilterSource] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [managing, setManaging] = useState<SourceSummary | 'new' | null>(null)

  const manualSources = useMemo(() => sources.filter((s) => !s.fromHours), [sources])
  const yearRows = useMemo(() => rows.filter((r) => r.date.startsWith(`${year}-`)), [rows, year])
  const visibleRows = useMemo(
    () => (filterSource ? yearRows.filter((r) => r.sourceId === filterSource) : yearRows),
    [yearRows, filterSource],
  )
  const yearTotal = sumAmounts(yearRows)

  const totalsBySource = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of yearRows) map.set(r.sourceId, (map.get(r.sourceId) ?? 0) + r.amount)
    return map
  }, [yearRows])

  const months = useMemo(() => {
    const groups: { key: string; rows: IncomeRow[] }[] = []
    for (const row of visibleRows) {
      const key = monthKey(row.date)
      const last = groups[groups.length - 1]
      if (last?.key === key) last.rows.push(row)
      else groups.push({ key, rows: [row] })
    }
    return groups
  }, [visibleRows])

  const close = useCallback(() => setEditing(null), [])
  const openEdit = useCallback(
    (row: IncomeRow) => {
      if (row.fromHours) onOpenHours()
      else setEditing(row.id)
    },
    [onOpenHours],
  )

  const preferredSource =
    filterSource && manualSources.some((s) => s.id === filterSource)
      ? filterSource
      : manualSources[0]?.id ?? NEW_SOURCE

  const editorFor = (row: IncomeRow | null) => (
    <IncomeEditor
      row={row}
      initialSourceId={row ? row.sourceId : preferredSource}
      manualSources={manualSources}
      onSave={(input, newSourceName) => {
        onSaveEntry(row ? row.id : null, input, newSourceName)
        close()
      }}
      onDelete={
        row
          ? () => {
              onDeleteEntry(row.id)
              close()
            }
          : undefined
      }
      onCancel={close}
    />
  )

  return (
    <>
      <section className="section-block" aria-label="Income sources">
        <div className="section-head">
          <h2 className="section-title">Sources</h2>
          <span className="section-total">{formatMoney(yearTotal)} in {year}</span>
        </div>
        <div className="source-grid">
          <button
            type="button"
            className={`source-card ${filterSource === null ? 'is-active' : ''}`}
            onClick={() => setFilterSource(null)}
          >
            <span className="source-name">All income</span>
            <span className="source-amount">{formatMoney(yearTotal)}</span>
          </button>
          {sources.map((s) => (
            <div key={s.id} className={`source-card ${filterSource === s.id ? 'is-active' : ''}`}>
              <button
                type="button"
                className="source-card-main"
                onClick={() => setFilterSource(filterSource === s.id ? null : s.id)}
              >
                <span className="source-name">
                  {s.name}
                  {s.fromHours && <span className="source-tag">Hours</span>}
                </span>
                <span className="source-amount">{formatMoney(totalsBySource.get(s.id) ?? 0)}</span>
              </button>
              {!s.fromHours && (
                <button
                  type="button"
                  className="source-edit"
                  aria-label={`Edit ${s.name}`}
                  onClick={() => setManaging(s)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M11.5 2.5l2 2L6 12H4v-2l7.5-7.5z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              )}
            </div>
          ))}
          <button type="button" className="source-card source-add" onClick={() => setManaging('new')}>
            + Add source
          </button>
        </div>

        {managing && (
          <SourcePanel
            key={managing === 'new' ? 'new' : managing.id}
            source={managing === 'new' ? null : managing}
            entryCount={managing === 'new' ? 0 : rows.filter((r) => r.sourceId === managing.id).length}
            onSave={(name) => {
              if (managing === 'new') setFilterSource(onAddSource(name).id)
              else onRenameSource(managing.id, name)
              setManaging(null)
            }}
            onDelete={() => {
              if (managing !== 'new') {
                onDeleteSource(managing.id)
                if (filterSource === managing.id) setFilterSource(null)
              }
              setManaging(null)
            }}
            onCancel={() => setManaging(null)}
          />
        )}
      </section>

      <section className="entry-section" aria-label="Income entries">
        <div className="entry-toolbar">
          <h2 className="section-title">
            {filterSource ? sources.find((s) => s.id === filterSource)?.name ?? 'Income' : 'All income'}
          </h2>
          <div className="entry-actions">
            <button type="button" className="btn btn-ghost" onClick={onImport}>
              Import CSV
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onExport(visibleRows)}>
              Export CSV
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setEditing('new')}
              disabled={editing === 'new'}
            >
              Add income
            </button>
          </div>
        </div>

        <ul className="entry-list">
          {editing === 'new' && <li className="entry-item is-editing is-opening">{editorFor(null)}</li>}

          {visibleRows.length === 0 && editing !== 'new' && (
            <li className="entry-empty">
              {sources.length === 0
                ? 'Add a source like “Freelance” or “Scholarship”, then log income as it comes in.'
                : `No income recorded in ${year} yet.`}
            </li>
          )}

          {months.map((group) => (
            <li key={group.key} className="month-group">
              <div className="month-header">
                <span>{formatMonth(group.key)}</span>
                <span>{formatMoney(sumAmounts(group.rows))}</span>
              </div>
              <ul className="entry-list">
                {group.rows.map((row) =>
                  editing === row.id ? (
                    <li key={row.id} className="entry-item is-editing is-opening">
                      {editorFor(row)}
                    </li>
                  ) : (
                    <IncomeRowItem key={row.id} row={row} line={tithe.lines.get(row.id)} onOpen={openEdit} />
                  ),
                )}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function sameLine(a?: TitheLine, b?: TitheLine): boolean {
  return a === b || (!!a && !!b && a.status === b.status && a.due === b.due && a.covered === b.covered)
}

const IncomeRowItem = memo(
  function IncomeRowItem({
    row,
    line,
    onOpen,
  }: {
    row: IncomeRow
    line?: TitheLine
    onOpen: (row: IncomeRow) => void
  }) {
    const status = line?.status ?? 'owed'
    return (
      <li className="entry-item">
        <button
          type="button"
          className="entry-row"
          onClick={() => onOpen(row)}
          title={row.fromHours ? 'From an Hours cash-out — edit it on the Hours tab' : undefined}
        >
          <div className="entry-row-main">
            <span className="entry-date">{row.sourceName}</span>
            <span className="entry-range">{formatLocalDate(row.date)}</span>
            {row.note && <span className="entry-note">{row.note}</span>}
          </div>
          <div className="entry-row-meta">
            <span className="entry-hours">{formatMoney(row.amount)}</span>
            <span
              className={`entry-badge is-tithe-${status}`}
              title={
                line && status !== 'exempt'
                  ? `${formatMoney(line.covered)} of ${formatMoney(line.due)} tithe paid`
                  : undefined
              }
            >
              {STATUS_LABEL[status]}
            </span>
          </div>
        </button>
      </li>
    )
  },
  // Rows are rebuilt on every change, so compare what is shown, not object identity.
  (prev, next) =>
    prev.onOpen === next.onOpen &&
    sameLine(prev.line, next.line) &&
    prev.row.id === next.row.id &&
    prev.row.sourceName === next.row.sourceName &&
    prev.row.date === next.row.date &&
    prev.row.amount === next.row.amount &&
    prev.row.note === next.row.note &&
    prev.row.fromHours === next.row.fromHours,
)

type IncomeEditorProps = {
  row: IncomeRow | null
  initialSourceId: string
  manualSources: SourceSummary[]
  /** Throws on invalid input. */
  onSave: (input: IncomeEntryInput, newSourceName?: string) => void
  onDelete?: () => void
  onCancel: () => void
}

/** Holds its own draft so typing doesn't re-render the whole list. */
function IncomeEditor({ row, initialSourceId, manualSources, onSave, onDelete, onCancel }: IncomeEditorProps) {
  const [draft, setDraft] = useState<Draft>(() =>
    row
      ? {
          sourceId: row.sourceId,
          newSourceName: '',
          date: row.date,
          amountText: String(row.amount),
          note: row.note ?? '',
          titheExempt: row.titheExempt,
        }
      : {
          sourceId: initialSourceId,
          newSourceName: '',
          date: todayLocal(),
          amountText: '',
          note: '',
          titheExempt: false,
        },
  )
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    try {
      const isNewSource = draft.sourceId === NEW_SOURCE
      if (isNewSource && !draft.newSourceName.trim()) throw new Error('Name the new source')
      if (draft.amountText.trim() === '') throw new Error('Enter an amount')
      onSave(
        {
          sourceId: isNewSource ? NEW_SOURCE : draft.sourceId,
          date: draft.date,
          amount: Number(draft.amountText),
          note: draft.note,
          titheExempt: draft.titheExempt,
        },
        isNewSource ? draft.newSourceName : undefined,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save income')
    }
  }

  return (
    <div className="entry-editor is-opening">
      <h3>{row ? 'Edit income' : 'Add income'}</h3>
      <label className="field">
        <span>Source</span>
        <select
          value={draft.sourceId}
          onChange={(e) => setDraft((d) => ({ ...d, sourceId: e.target.value }))}
        >
          {manualSources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value={NEW_SOURCE}>+ New source…</option>
        </select>
      </label>
      {draft.sourceId === NEW_SOURCE && (
        <label className="field">
          <span>New source name</span>
          <input
            type="text"
            autoFocus
            placeholder="Freelance, tutoring, gifts…"
            value={draft.newSourceName}
            onChange={(e) => setDraft((d) => ({ ...d, newSourceName: e.target.value }))}
          />
        </label>
      )}
      <div className="form-grid">
        <label className="field">
          <span>Amount</span>
          <div className="field-inline">
            <span className="field-prefix">$</span>
            <input
              type="number"
              min={0.01}
              step={0.01}
              inputMode="decimal"
              autoFocus={draft.sourceId !== NEW_SOURCE}
              value={draft.amountText}
              onChange={(e) => setDraft((d) => ({ ...d, amountText: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save()
              }}
            />
          </div>
        </label>
        <label className="field">
          <span>Date received</span>
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
          />
        </label>
      </div>
      <label className="field">
        <span>Note</span>
        <input
          type="text"
          placeholder="Paycheck, invoice #12…"
          value={draft.note}
          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
        />
      </label>
      <label className="field checkbox-field">
        <input
          type="checkbox"
          checked={draft.titheExempt}
          onChange={(e) => setDraft((d) => ({ ...d, titheExempt: e.target.checked }))}
        />
        <span>Don’t count toward tithing</span>
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="entry-editor-actions">
        {onDelete && (
          <button type="button" className="btn btn-danger" onClick={onDelete}>
            Delete
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={save}>
          Save
        </button>
      </div>
    </div>
  )
}

type SourcePanelProps = {
  source: SourceSummary | null
  entryCount: number
  /** Throws on invalid input. */
  onSave: (name: string) => void
  onDelete: () => void
  onCancel: () => void
}

function SourcePanel({ source, entryCount, onSave, onDelete, onCancel }: SourcePanelProps) {
  const [name, setName] = useState(source?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = () => {
    try {
      onSave(name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save source')
    }
  }

  return (
    <div className="inline-panel">
      <label className="field">
        <span>{source ? 'Rename source' : 'New source name'}</span>
        <input
          type="text"
          autoFocus
          placeholder="Freelance, tutoring, gifts…"
          value={name}
          onChange={(e) => {
            setError(null)
            setName(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') onCancel()
          }}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      {confirmDelete ? (
        <div className="bank-confirm">
          <p className="bank-confirm-text">
            Delete this source
            {entryCount > 0 ? ` and its ${entryCount} ${entryCount === 1 ? 'entry' : 'entries'}` : ''}? This
            can’t be undone.
          </p>
          <div className="bank-confirm-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
            <button type="button" className="btn btn-danger btn-danger-solid" onClick={onDelete}>
              Delete
            </button>
          </div>
        </div>
      ) : (
        <div className="entry-editor-actions">
          {source && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              Delete
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save
          </button>
        </div>
      )}
    </div>
  )
}
