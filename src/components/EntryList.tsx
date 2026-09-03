import { useEffect, useState } from 'react'
import {
  addHoursToLocalDatetime,
  entryDurationHours,
  formatClockTime,
  formatHours,
  formatShortDate,
  fromDatetimeLocalValue,
  hoursBetweenLocalDatetimes,
  toDatetimeLocalValue,
} from '../lib/time'
import type { HistoryFilter, TimeEntry } from '../types'

type EntryListProps = {
  jobId: string
  entries: TimeEntry[]
  filter: HistoryFilter
  onFilterChange: (filter: HistoryFilter) => void
  onAdd: (start: string, end: string, note?: string) => void
  onUpdate: (id: string, start: string, end: string | null, note?: string) => void
  onDelete: (id: string) => void
  onExport: () => void
}

type EndMode = 'time' | 'hours'

type Draft = {
  start: string
  end: string
  hoursText: string
  endMode: EndMode
  note: string
  openShift: boolean
}

type EditorMode = 'add' | 'edit'

export function EntryList({
  jobId,
  entries,
  filter,
  onFilterChange,
  onAdd,
  onUpdate,
  onDelete,
  onExport,
}: EntryListProps) {
  const [mode, setMode] = useState<EditorMode | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(() => emptyDraft())

  useEffect(() => {
    setMode(null)
    setEditingId(null)
    setClosing(false)
    setError(null)
  }, [jobId])

  const openEditor = (entry?: TimeEntry) => {
    if (closing) return
    setError(null)
    setClosing(false)
    if (entry) {
      setMode('edit')
      setEditingId(entry.id)
      setDraft({
        start: toDatetimeLocalValue(entry.start),
        end: entry.end ? toDatetimeLocalValue(entry.end) : '',
        hoursText: entry.end
          ? String(
              hoursBetweenLocalDatetimes(
                toDatetimeLocalValue(entry.start),
                toDatetimeLocalValue(entry.end),
              ) ?? 1,
            )
          : '1',
        endMode: 'time',
        note: entry.note ?? '',
        openShift: entry.end === null,
      })
    } else {
      setMode('add')
      setEditingId(null)
      setDraft(emptyDraft())
    }
  }

  const requestClose = () => {
    if (!mode || closing) return
    setClosing(true)
  }

  const finishClose = () => {
    if (!closing) return
    setClosing(false)
    setMode(null)
    setEditingId(null)
    setError(null)
  }

  const save = () => {
    try {
      const start = fromDatetimeLocalValue(draft.start)
      let endLocal = draft.end
      if (!draft.openShift && draft.endMode === 'hours') {
        const hours = Number(draft.hoursText)
        if (draft.hoursText.trim() === '' || Number.isNaN(hours) || hours <= 0) {
          throw new Error('Enter hours greater than 0')
        }
        endLocal = addHoursToLocalDatetime(draft.start, hours)
      }
      if (mode === 'add') {
        if (!endLocal) throw new Error('End time is required')
        onAdd(start, fromDatetimeLocalValue(endLocal), draft.note)
      } else if (mode === 'edit' && editingId) {
        const end = draft.openShift ? null : fromDatetimeLocalValue(endLocal)
        if (!draft.openShift && !endLocal) throw new Error('End time is required')
        onUpdate(editingId, start, end, draft.note)
      }
      requestClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry')
    }
  }

  const remove = () => {
    if (!editingId) return
    onDelete(editingId)
    setClosing(false)
    setMode(null)
    setEditingId(null)
    setError(null)
  }

  const editorClassName = `entry-editor ${closing ? 'is-closing' : 'is-opening'}`
  const endPreview = formatEndPreview(draft.start, draft.end)

  const editorForm = (
    <div
      className={editorClassName}
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return
        if (closing) finishClose()
      }}
    >
      <h3>{mode === 'add' ? 'Add time' : 'Edit time'}</h3>
      <label className="field">
        <span>Start</span>
        <input
          type="datetime-local"
          value={draft.start}
          onChange={(e) => {
            const start = e.target.value
            setDraft((d) => applyHoursToDraft({ ...d, start }))
          }}
        />
      </label>
      {!draft.openShift && (
        <>
          <fieldset className="field">
            <legend>End with</legend>
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${draft.endMode === 'time' ? 'is-active' : ''}`}
                onClick={() => setDraft((d) => ({ ...d, endMode: 'time' }))}
              >
                End time
              </button>
              <button
                type="button"
                className={`chip ${draft.endMode === 'hours' ? 'is-active' : ''}`}
                onClick={() =>
                  setDraft((d) =>
                    applyHoursToDraft({
                      ...d,
                      endMode: 'hours',
                      hoursText:
                        d.hoursText ||
                        String(hoursBetweenLocalDatetimes(d.start, d.end) ?? 1),
                    }),
                  )
                }
              >
                Hours
              </button>
            </div>
          </fieldset>
          {draft.endMode === 'time' ? (
            <label className="field">
              <span>End</span>
              <input
                type="datetime-local"
                value={draft.end}
                onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))}
              />
            </label>
          ) : (
            <label className="field">
              <span>Hours</span>
              <div className="field-inline">
                <input
                  type="number"
                  min={0.25}
                  step={0.25}
                  inputMode="decimal"
                  value={draft.hoursText}
                  onChange={(e) =>
                    setDraft((d) => applyHoursToDraft({ ...d, hoursText: e.target.value }))
                  }
                />
                <span className="field-suffix">hrs</span>
              </div>
              {endPreview && <p className="entry-end-preview">{endPreview}</p>}
            </label>
          )}
        </>
      )}
      {mode === 'edit' && (
        <label className="field checkbox-field">
          <input
            type="checkbox"
            checked={draft.openShift}
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                openShift: e.target.checked,
                end: e.target.checked
                  ? ''
                  : d.end || toDatetimeLocalValue(new Date().toISOString()),
              }))
            }
          />
          <span>Still clocked in</span>
        </label>
      )}
      <label className="field">
        <span>Note</span>
        <input
          type="text"
          placeholder="front desk, OT…"
          value={draft.note}
          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="entry-editor-actions">
        {mode === 'edit' && (
          <button type="button" className="btn btn-danger" onClick={remove}>
            Delete
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={requestClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={save}>
          Save
        </button>
      </div>
    </div>
  )

  return (
    <section className="entry-section" aria-label="Time history">
      <div className="entry-toolbar">
        <div className="chip-row" role="tablist" aria-label="History filter">
          {(
            [
              ['today', 'Today'],
              ['week', 'This week'],
              ['period', 'This period'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              className={`chip ${filter === value ? 'is-active' : ''}`}
              onClick={() => onFilterChange(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="entry-actions">
          <button type="button" className="btn btn-ghost" onClick={onExport}>
            Export CSV
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openEditor()}
            disabled={mode === 'add' && !closing}
          >
            Add time
          </button>
        </div>
      </div>

      <ul className="entry-list">
        {mode === 'add' && (
          <li className={`entry-item is-editing ${closing ? 'is-closing' : 'is-opening'}`}>
            {editorForm}
          </li>
        )}

        {entries.length === 0 && mode !== 'add' && (
          <li className="entry-empty">No shifts in this view yet.</li>
        )}

        {entries.map((entry) => {
          const open = entry.end === null
          const hours = open ? null : entryDurationHours(entry)
          const isEditing = mode === 'edit' && editingId === entry.id

          return (
            <li
              key={entry.id}
              className={`entry-item ${isEditing ? 'is-editing' : ''} ${isEditing && closing ? 'is-closing' : ''} ${isEditing && !closing ? 'is-opening' : ''}`}
            >
              {isEditing ? (
                editorForm
              ) : (
                <button
                  type="button"
                  className="entry-row"
                  onClick={() => openEditor(entry)}
                  disabled={closing}
                >
                  <div className="entry-row-main">
                    <span className="entry-date">{formatShortDate(entry.start)}</span>
                    <span className="entry-range">
                      {formatClockTime(entry.start)}
                      {' – '}
                      {open ? 'now' : formatClockTime(entry.end!)}
                    </span>
                    {entry.note && <span className="entry-note">{entry.note}</span>}
                  </div>
                  <div className="entry-row-meta">
                    <span className="entry-hours">
                      {open ? 'Live' : `${formatHours(hours!)} hrs`}
                    </span>
                    <span
                      className={`entry-badge ${entry.paidOutAt ? 'is-paid' : open ? 'is-open' : 'is-unpaid'}`}
                    >
                      {entry.paidOutAt ? 'Paid' : open ? 'Open' : 'Unpaid'}
                    </span>
                  </div>
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function emptyDraft(): Draft {
  const end = new Date()
  const start = new Date(end.getTime() - 60 * 60 * 1000)
  return {
    start: toDatetimeLocalValue(start.toISOString()),
    end: toDatetimeLocalValue(end.toISOString()),
    hoursText: '1',
    endMode: 'hours',
    note: '',
    openShift: false,
  }
}

function applyHoursToDraft(draft: Draft): Draft {
  if (draft.endMode !== 'hours' || draft.openShift) return draft
  const hours = Number(draft.hoursText)
  if (!draft.start || draft.hoursText.trim() === '' || Number.isNaN(hours) || hours <= 0) {
    return draft
  }
  try {
    return {
      ...draft,
      end: addHoursToLocalDatetime(draft.start, hours),
    }
  } catch {
    return draft
  }
}

function formatEndPreview(startLocal: string, endLocal: string): string | null {
  const start = new Date(startLocal)
  const end = new Date(endLocal)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return null
  }
  const time = formatClockTime(end.toISOString())
  if (start.toDateString() === end.toDateString()) {
    return `Ends at ${time}`
  }
  return `Ends ${formatShortDate(end.toISOString())} at ${time}`
}
