import { useMemo, useState } from 'react'
import {
  formatLocalDate,
  formatMonth,
  monthKey,
  sumAmounts,
  todayLocal,
  type IncomeRow,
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
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(''))
  const [error, setError] = useState<string | null>(null)
  const [managing, setManaging] = useState<string | 'new' | null>(null)
  const [sourceName, setSourceName] = useState('')
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const manualSources = sources.filter((s) => !s.fromHours)
  const yearRows = useMemo(() => rows.filter((r) => r.date.startsWith(`${year}-`)), [rows, year])
  const visibleRows = filterSource ? yearRows.filter((r) => r.sourceId === filterSource) : yearRows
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

  const openNew = () => {
    const preferred =
      filterSource && manualSources.some((s) => s.id === filterSource)
        ? filterSource
        : manualSources[0]?.id ?? NEW_SOURCE
    setDraft(emptyDraft(preferred))
    setError(null)
    setEditing('new')
  }

  const openEdit = (row: IncomeRow) => {
    if (row.fromHours) {
      onOpenHours()
      return
    }
    setDraft({
      sourceId: row.sourceId,
      newSourceName: '',
      date: row.date,
      amountText: String(row.amount),
      note: row.note ?? '',
      titheExempt: row.titheExempt,
    })
    setError(null)
    setEditing(row.id)
  }

  const save = () => {
    try {
      const isNewSource = draft.sourceId === NEW_SOURCE
      if (isNewSource && !draft.newSourceName.trim()) throw new Error('Name the new source')
      if (draft.amountText.trim() === '') throw new Error('Enter an amount')
      onSaveEntry(
        editing === 'new' ? null : editing,
        {
          sourceId: isNewSource ? NEW_SOURCE : draft.sourceId,
          date: draft.date,
          amount: Number(draft.amountText),
          note: draft.note,
          titheExempt: draft.titheExempt,
        },
        isNewSource ? draft.newSourceName : undefined,
      )
      setEditing(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save income')
    }
  }

  const startManage = (source: SourceSummary | null) => {
    setManaging(source ? source.id : 'new')
    setSourceName(source ? source.name : '')
    setSourceError(null)
    setConfirmDelete(false)
  }

  const saveSource = () => {
    try {
      if (managing === 'new') {
        const created = onAddSource(sourceName)
        setFilterSource(created.id)
      } else if (managing) {
        onRenameSource(managing, sourceName)
      }
      setManaging(null)
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Could not save source')
    }
  }

  const managedEntryCount =
    managing && managing !== 'new' ? rows.filter((r) => r.sourceId === managing).length : 0

  const editor = (
    <div className="entry-editor is-opening">
      <h3>{editing === 'new' ? 'Add income' : 'Edit income'}</h3>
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
        {editing !== 'new' && editing && (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              onDeleteEntry(editing)
              setEditing(null)
            }}
          >
            Delete
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={save}>
          Save
        </button>
      </div>
    </div>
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
                  onClick={() => startManage(s)}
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
          <button type="button" className="source-card source-add" onClick={() => startManage(null)}>
            + Add source
          </button>
        </div>

        {managing && (
          <div className="inline-panel">
            <label className="field">
              <span>{managing === 'new' ? 'New source name' : 'Rename source'}</span>
              <input
                type="text"
                autoFocus
                placeholder="Freelance, tutoring, gifts…"
                value={sourceName}
                onChange={(e) => {
                  setSourceError(null)
                  setSourceName(e.target.value)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveSource()
                  if (e.key === 'Escape') setManaging(null)
                }}
              />
            </label>
            {sourceError && <p className="form-error">{sourceError}</p>}
            {confirmDelete ? (
              <div className="bank-confirm">
                <p className="bank-confirm-text">
                  Delete this source
                  {managedEntryCount > 0
                    ? ` and its ${managedEntryCount} ${managedEntryCount === 1 ? 'entry' : 'entries'}`
                    : ''}
                  ? This can’t be undone.
                </p>
                <div className="bank-confirm-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
                    Keep it
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-danger-solid"
                    onClick={() => {
                      if (managing !== 'new') onDeleteSource(managing)
                      if (filterSource === managing) setFilterSource(null)
                      setManaging(null)
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <div className="entry-editor-actions">
                {managing !== 'new' && (
                  <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
                    Delete
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={() => setManaging(null)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary" onClick={saveSource}>
                  Save
                </button>
              </div>
            )}
          </div>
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
              onClick={openNew}
              disabled={editing === 'new'}
            >
              Add income
            </button>
          </div>
        </div>

        <ul className="entry-list">
          {editing === 'new' && <li className="entry-item is-editing is-opening">{editor}</li>}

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
                {group.rows.map((row) => {
                  const line = tithe.lines.get(row.id)
                  const status = line?.status ?? 'owed'
                  return (
                    <li
                      key={row.id}
                      className={`entry-item ${editing === row.id ? 'is-editing is-opening' : ''}`}
                    >
                      {editing === row.id ? (
                        editor
                      ) : (
                        <button
                          type="button"
                          className="entry-row"
                          onClick={() => openEdit(row)}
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
                      )}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function emptyDraft(sourceId: string): Draft {
  return {
    sourceId,
    newSourceName: '',
    date: todayLocal(),
    amountText: '',
    note: '',
    titheExempt: false,
  }
}
