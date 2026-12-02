import { useEffect, useMemo, useRef, useState } from 'react'
import { formatLocalDate } from '../lib/finance'
import { guessColumn, looksLikeHeader, parseAmount, parseCsv, parseDate, parseFlag } from '../lib/csvImport'
import { createId, formatMoney } from '../lib/time'
import type { GiftInput, IncomeEntryInput } from '../store'
import type { Gift, GiftKind, IncomeEntry, IncomeSource } from '../types'

type Kind = 'giving' | 'income'

type FieldDef = { key: string; label: string; required?: boolean; aliases: string[] }

const FIELDS: Record<Kind, FieldDef[]> = {
  giving: [
    { key: 'date', label: 'Date', required: true, aliases: ['date', 'day', 'paid on', 'when'] },
    { key: 'amount', label: 'Amount', required: true, aliases: ['amount', 'total', 'value', 'sum'] },
    { key: 'recipient', label: 'Paid to', aliases: ['recipient', 'paid to', 'payee', 'organization', 'charity', 'church'] },
    { key: 'note', label: 'Note', aliases: ['note', 'notes', 'reason', 'memo', 'description', 'details', 'comment'] },
    { key: 'kind', label: 'Type', aliases: ['type', 'kind', 'category'] },
    { key: 'taxDeductible', label: 'Tax-deductible', aliases: ['tax deductible', 'deductible'] },
  ],
  income: [
    { key: 'date', label: 'Date', required: true, aliases: ['date', 'day', 'received', 'paid on', 'when'] },
    { key: 'amount', label: 'Amount', required: true, aliases: ['amount', 'total', 'value', 'sum', 'net', 'gross'] },
    { key: 'source', label: 'Source', aliases: ['source', 'from', 'payer', 'employer', 'client', 'stream', 'job'] },
    { key: 'note', label: 'Note', aliases: ['note', 'notes', 'memo', 'description', 'details', 'comment', 'reason'] },
    { key: 'titheExempt', label: 'Tithe-exempt', aliases: ['tithe exempt', 'exempt', 'no tithe'] },
  ],
}

type Mapping = Record<string, number>

type PreviewRow = {
  line: number
  date: string | null
  amount: number | null
  label: string
  note: string
  kind?: GiftKind
  error?: string
  duplicate: boolean
}

type CsvImportDialogProps = {
  open: boolean
  kind: Kind
  gifts: Gift[]
  incomeEntries: IncomeEntry[]
  sources: IncomeSource[]
  onClose: () => void
  onImportGifts: (inputs: GiftInput[]) => void
  onImportIncome: (newSources: IncomeSource[], inputs: IncomeEntryInput[]) => void
}

const NEW_SOURCE = '__new'

function dupKey(date: string, amount: number, label: string): string {
  return `${date}|${amount.toFixed(2)}|${label.trim().toLowerCase()}`
}

function parseKind(raw: string, fallback: GiftKind): GiftKind {
  if (/tith/i.test(raw)) return 'tithing'
  if (/donat|charit|gift/i.test(raw)) return 'donation'
  return fallback
}

function guessMapping(kind: Kind, header: string[] | null, body: string[][]): Mapping {
  const mapping: Mapping = {}
  const used = new Set<number>()
  const columns = Math.max(0, ...body.map((r) => r.length), header?.length ?? 0)

  for (const field of FIELDS[kind]) {
    let index = -1
    if (header) {
      const guess = guessColumn(header, field.aliases)
      if (guess !== -1 && !used.has(guess)) index = guess
    } else if (field.key === 'date' || field.key === 'amount') {
      // No headers: find the first column whose values mostly parse.
      const parse = field.key === 'date' ? parseDate : parseAmount
      for (let c = 0; c < columns; c++) {
        if (used.has(c)) continue
        const ok = body.filter((r) => parse(r[c] ?? '') !== null).length
        if (body.length > 0 && ok / body.length >= 0.6) {
          index = c
          break
        }
      }
    }
    mapping[field.key] = index
    if (index !== -1) used.add(index)
  }
  return mapping
}

export function CsvImportDialog({
  open,
  kind,
  gifts,
  incomeEntries,
  sources,
  onClose,
  onImportGifts,
  onImportIncome,
}: CsvImportDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<string[][] | null>(null)
  const [fileName, setFileName] = useState('')
  const [pasteText, setPasteText] = useState('')
  const [hasHeader, setHasHeader] = useState(true)
  const [mapping, setMapping] = useState<Mapping>({})
  const [defaultKind, setDefaultKind] = useState<GiftKind>('tithing')
  const [defaultSource, setDefaultSource] = useState<string>(NEW_SOURCE)
  const [newSourceName, setNewSourceName] = useState('')
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setRows(null)
    setFileName('')
    setPasteText('')
    setError(null)
    setSkipDuplicates(true)
    setDefaultKind('tithing')
    setDefaultSource(sources[0]?.id ?? NEW_SOURCE)
    setNewSourceName('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind])

  const loadText = (text: string, name: string) => {
    const parsed = parseCsv(text)
    if (parsed.length === 0) {
      setError('No rows found in that file.')
      return
    }
    const header = looksLikeHeader(parsed[0])
    setRows(parsed)
    setFileName(name)
    setHasHeader(header)
    setMapping(guessMapping(kind, header ? parsed[0] : null, header ? parsed.slice(1) : parsed))
    setError(null)
  }

  const header = rows && hasHeader ? rows[0] : null
  const body = useMemo(() => (rows ? (hasHeader ? rows.slice(1) : rows) : []), [rows, hasHeader])
  const columnCount = Math.max(0, ...(rows ?? []).map((r) => r.length))
  const columnLabels = Array.from({ length: columnCount }, (_, i) => {
    const name = header?.[i]?.trim()
    const sample = body[0]?.[i]?.trim()
    if (name) return name
    return `Column ${i + 1}${sample ? ` (e.g. ${sample.slice(0, 24)})` : ''}`
  })

  const sourceNameById = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources])
  const defaultSourceName =
    defaultSource === NEW_SOURCE ? newSourceName.trim() : sourceNameById.get(defaultSource) ?? ''

  const preview = useMemo<PreviewRow[]>(() => {
    const cell = (row: string[], key: string) => {
      const i = mapping[key] ?? -1
      return i >= 0 ? (row[i] ?? '').trim() : ''
    }

    const existing = new Map<string, number>()
    const bump = (key: string) => existing.set(key, (existing.get(key) ?? 0) + 1)
    if (kind === 'giving') {
      for (const g of gifts) bump(dupKey(g.date, g.amount, g.recipient ?? ''))
    } else {
      for (const e of incomeEntries) bump(dupKey(e.date, e.amount, sourceNameById.get(e.sourceId) ?? ''))
    }

    return body.map((row, index) => {
      const date = parseDate(cell(row, 'date'))
      const amount = parseAmount(cell(row, 'amount'))
      const label =
        kind === 'giving' ? cell(row, 'recipient') : cell(row, 'source') || defaultSourceName
      const result: PreviewRow = {
        line: index + (hasHeader ? 2 : 1),
        date,
        amount,
        label,
        note: cell(row, 'note'),
        kind: kind === 'giving' ? parseKind(cell(row, 'kind'), defaultKind) : undefined,
        duplicate: false,
      }
      if (!date) result.error = cell(row, 'date') ? `Can’t read date “${cell(row, 'date')}”` : 'Missing date'
      else if (amount === null) result.error = cell(row, 'amount') ? `Can’t read amount “${cell(row, 'amount')}”` : 'Missing amount'
      else if (amount <= 0) result.error = 'Amount must be more than 0'
      else if (kind === 'income' && !label) result.error = 'No source'
      if (!result.error && date && amount !== null) {
        const key = dupKey(date, amount, label)
        const count = existing.get(key) ?? 0
        if (count > 0) {
          result.duplicate = true
          existing.set(key, count - 1)
        }
      }
      return result
    })
  }, [body, mapping, kind, gifts, incomeEntries, sourceNameById, defaultKind, defaultSourceName, hasHeader])

  const importable = preview.filter((r) => !r.error && !(skipDuplicates && r.duplicate))
  const errorCount = preview.filter((r) => r.error).length
  const duplicateCount = preview.filter((r) => !r.error && r.duplicate).length
  const total = importable.reduce((sum, r) => sum + (r.amount ?? 0), 0)
  const missingRequired = FIELDS[kind].filter((f) => f.required && (mapping[f.key] ?? -1) < 0)

  if (!open) return null

  const runImport = () => {
    try {
      if (importable.length === 0) throw new Error('Nothing to import.')
      const rowsByLine = new Map(body.map((row, index) => [index + (hasHeader ? 2 : 1), row]))
      const cell = (row: string[], key: string) => {
        const i = mapping[key] ?? -1
        return i >= 0 ? (row[i] ?? '').trim() : ''
      }

      if (kind === 'giving') {
        onImportGifts(
          importable.map((r) => {
            const row = rowsByLine.get(r.line)!
            return {
              kind: r.kind ?? defaultKind,
              date: r.date!,
              amount: r.amount!,
              recipient: r.label || undefined,
              note: r.note || undefined,
              taxDeductible: parseFlag(cell(row, 'taxDeductible')) || undefined,
            }
          }),
        )
      } else {
        const byName = new Map(sources.map((s) => [s.name.trim().toLowerCase(), s.id]))
        const created: IncomeSource[] = []
        const idFor = (name: string) => {
          const key = name.trim().toLowerCase()
          let id = byName.get(key)
          if (!id) {
            id = createId()
            byName.set(key, id)
            created.push({ id, name: name.trim() })
          }
          return id
        }
        const inputs = importable.map((r) => {
          const row = rowsByLine.get(r.line)!
          return {
            sourceId: idFor(r.label),
            date: r.date!,
            amount: r.amount!,
            note: r.note || undefined,
            titheExempt: parseFlag(cell(row, 'titheExempt')) || undefined,
          }
        })
        onImportIncome(created, inputs)
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed')
    }
  }

  const needsDefaultSource = kind === 'income' && (mapping.source ?? -1) < 0
  const title = kind === 'giving' ? 'Import giving' : 'Import income'

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-sheet modal-wide"
        role="dialog"
        aria-labelledby="import-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="import-title">{title}</h2>
            {fileName && <p className="settings-job-label">{fileName}</p>}
          </div>
        </div>

        {!rows ? (
          <>
            <p className="account-copy">
              Choose a CSV file, or copy rows from Excel or Google Sheets (with the header row) and
              paste them below. Dates and amounts are required; other columns are optional.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                file
                  .text()
                  .then((text) => loadText(text, file.name))
                  .catch(() => setError('Could not read that file.'))
              }}
            />
            <button type="button" className="btn btn-secondary import-file-btn" onClick={() => fileRef.current?.click()}>
              Choose CSV file…
            </button>
            <label className="field">
              <span>Or paste rows</span>
              <textarea
                className="import-paste"
                rows={6}
                placeholder={
                  kind === 'giving'
                    ? 'Date\tAmount\tRecipient\tReason\n4/29/2024\t$400.00\tCrossroads\tTithes'
                    : 'Date\tAmount\tSource\tNote\n1/15/2026\t$1,200.00\tFreelance\tInvoice 12'
                }
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
            </label>
            {error && <p className="form-error">{error}</p>}
            <div className="settings-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!pasteText.trim()}
                onClick={() => loadText(pasteText, 'Pasted rows')}
              >
                Continue
              </button>
            </div>
          </>
        ) : (
          <>
            <label className="field checkbox-field">
              <input
                type="checkbox"
                checked={hasHeader}
                onChange={(e) => {
                  const next = e.target.checked
                  setHasHeader(next)
                  setMapping(guessMapping(kind, next ? rows[0] : null, next ? rows.slice(1) : rows))
                }}
              />
              <span>First row is column names</span>
            </label>

            <div className="import-mapping">
              {FIELDS[kind].map((field) => (
                <label key={field.key} className="field">
                  <span>
                    {field.label}
                    {field.required ? ' *' : ''}
                  </span>
                  <select
                    value={mapping[field.key] ?? -1}
                    onChange={(e) => setMapping((m) => ({ ...m, [field.key]: Number(e.target.value) }))}
                  >
                    <option value={-1}>— Not in file —</option>
                    {columnLabels.map((label, i) => (
                      <option key={i} value={i}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            {kind === 'giving' && (
              <fieldset className="field">
                <legend>{(mapping.kind ?? -1) >= 0 ? 'Type when the row doesn’t say' : 'Import as'}</legend>
                <div className="chip-row">
                  {(
                    [
                      ['tithing', 'Tithing'],
                      ['donation', 'Donation'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={`chip ${defaultKind === value ? 'is-active' : ''}`}
                      onClick={() => setDefaultKind(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {needsDefaultSource && (
              <div className="form-grid">
                <label className="field">
                  <span>Add all rows to source</span>
                  <select value={defaultSource} onChange={(e) => setDefaultSource(e.target.value)}>
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                    <option value={NEW_SOURCE}>+ New source…</option>
                  </select>
                </label>
                {defaultSource === NEW_SOURCE && (
                  <label className="field">
                    <span>New source name</span>
                    <input
                      type="text"
                      value={newSourceName}
                      placeholder="Freelance, tutoring…"
                      onChange={(e) => setNewSourceName(e.target.value)}
                    />
                  </label>
                )}
              </div>
            )}

            {missingRequired.length > 0 ? (
              <p className="form-error">
                Pick the {missingRequired.map((f) => f.label.toLowerCase()).join(' and ')} column.
              </p>
            ) : (
              <>
                <p className="import-summary">
                  <strong>{importable.length}</strong> to import · {formatMoney(total)}
                  {duplicateCount > 0 && ` · ${duplicateCount} already recorded`}
                  {errorCount > 0 && ` · ${errorCount} can’t be read`}
                </p>
                {duplicateCount > 0 && (
                  <label className="field checkbox-field">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                    />
                    <span>Skip rows that match an existing entry (same date, amount and {kind === 'giving' ? 'recipient' : 'source'})</span>
                  </label>
                )}
                <ul className="import-preview">
                  {preview.map((r) => {
                    const skipped = Boolean(r.error) || (skipDuplicates && r.duplicate)
                    return (
                      <li key={r.line} className={`import-row ${skipped ? 'is-skipped' : ''}`}>
                        <span className="import-row-main">
                          <span className="import-row-title">
                            {r.label || (kind === 'giving' ? (r.kind === 'tithing' ? 'Tithing' : 'Donation') : '—')}
                          </span>
                          <span className="import-row-sub">
                            {r.error
                              ? `Row ${r.line}: ${r.error}`
                              : `${r.date ? formatLocalDate(r.date) : ''} ${r.date?.slice(0, 4) ?? ''}${r.note ? ` · ${r.note}` : ''}`}
                          </span>
                        </span>
                        <span className="import-row-meta">
                          {r.amount !== null && !r.error && <span>{formatMoney(r.amount)}</span>}
                          <span
                            className={`entry-badge ${
                              r.error
                                ? 'is-import-error'
                                : r.duplicate
                                  ? 'is-tithe-exempt'
                                  : kind === 'giving'
                                    ? `is-gift-${r.kind}`
                                    : 'is-tithe-tithed'
                            }`}
                          >
                            {r.error
                              ? 'Error'
                              : r.duplicate
                                ? skipDuplicates
                                  ? 'Already in'
                                  : 'Duplicate'
                                : kind === 'giving'
                                  ? r.kind === 'tithing'
                                    ? 'Tithing'
                                    : 'Donation'
                                  : 'New'}
                          </span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}

            {error && <p className="form-error">{error}</p>}
            <div className="settings-actions">
              <button type="button" className="btn btn-ghost import-back" onClick={() => setRows(null)}>
                Back
              </button>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={missingRequired.length > 0 || importable.length === 0}
                onClick={runImport}
              >
                Import {importable.length > 0 ? importable.length : ''}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
