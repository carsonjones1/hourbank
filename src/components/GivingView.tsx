import { memo, useCallback, useMemo, useState } from 'react'
import { formatLocalDate, sumAmounts, todayLocal } from '../lib/finance'
import { formatMoney } from '../lib/time'
import type { GiftInput } from '../store'
import type { Gift, GiftKind } from '../types'

type GivingViewProps = {
  year: number
  gifts: Gift[]
  /** Throws on invalid input. */
  onSave: (id: string | null, input: GiftInput) => void
  onDelete: (id: string) => void
  onExport: (gifts: Gift[]) => void
  onImport: () => void
}

type KindFilter = 'all' | GiftKind

type Draft = {
  kind: GiftKind
  date: string
  amountText: string
  recipient: string
  note: string
  taxDeductible: boolean
}

export function GivingView({ year, gifts, onSave, onDelete, onExport, onImport }: GivingViewProps) {
  const [filter, setFilter] = useState<KindFilter>('all')
  const [editing, setEditing] = useState<string | 'new' | null>(null)

  const yearGifts = useMemo(
    () =>
      gifts
        .filter((g) => g.date.startsWith(`${year}-`))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [gifts, year],
  )
  const visible = useMemo(
    () => (filter === 'all' ? yearGifts : yearGifts.filter((g) => g.kind === filter)),
    [yearGifts, filter],
  )
  const tithingTotal = sumAmounts(yearGifts.filter((g) => g.kind === 'tithing'))
  const donationTotal = sumAmounts(yearGifts.filter((g) => g.kind === 'donation'))
  const deductibleTotal = sumAmounts(yearGifts.filter((g) => g.taxDeductible))

  const recipients = useMemo(
    () => [...new Set(gifts.map((g) => g.recipient).filter(Boolean) as string[])].sort(),
    [gifts],
  )

  const close = useCallback(() => setEditing(null), [])
  const openEdit = useCallback((gift: Gift) => setEditing(gift.id), [])

  const editorFor = (gift: Gift | null) => (
    <GiftEditor
      gift={gift}
      defaultKind={filter === 'tithing' ? 'tithing' : 'donation'}
      recipients={recipients}
      onSave={(input) => {
        onSave(gift ? gift.id : null, input)
        close()
      }}
      onDelete={
        gift
          ? () => {
              onDelete(gift.id)
              close()
            }
          : undefined
      }
      onCancel={close}
    />
  )

  return (
    <>
      <section className="stat-grid" aria-label={`Giving in ${year}`}>
        <div className="stat-tile">
          <span className="bank-label">Total given</span>
          <span className="stat-value">{formatMoney(tithingTotal + donationTotal)}</span>
        </div>
        <div className="stat-tile">
          <span className="bank-label">Tithing</span>
          <span className="stat-value">{formatMoney(tithingTotal)}</span>
        </div>
        <div className="stat-tile">
          <span className="bank-label">Donations</span>
          <span className="stat-value">{formatMoney(donationTotal)}</span>
        </div>
        <div className="stat-tile">
          <span className="bank-label">Tax-deductible</span>
          <span className="stat-value">{formatMoney(deductibleTotal)}</span>
        </div>
      </section>

      <section className="entry-section" aria-label="Giving history">
        <div className="entry-toolbar">
          <div className="chip-row" role="tablist" aria-label="Giving filter">
            {(
              [
                ['all', 'All'],
                ['tithing', 'Tithing'],
                ['donation', 'Donations'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={filter === value}
                className={`chip ${filter === value ? 'is-active' : ''}`}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="entry-actions">
            <button type="button" className="btn btn-ghost" onClick={onImport}>
              Import CSV
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onExport(visible)}>
              Export CSV
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setEditing('new')}
              disabled={editing === 'new'}
            >
              Add giving
            </button>
          </div>
        </div>

        <ul className="entry-list">
          {editing === 'new' && <li className="entry-item is-editing is-opening">{editorFor(null)}</li>}
          {visible.length === 0 && editing !== 'new' && (
            <li className="entry-empty">Nothing recorded in {year} yet.</li>
          )}
          {visible.map((gift) =>
            editing === gift.id ? (
              <li key={gift.id} className="entry-item is-editing is-opening">
                {editorFor(gift)}
              </li>
            ) : (
              <GiftRow key={gift.id} gift={gift} onOpen={openEdit} />
            ),
          )}
        </ul>
      </section>
    </>
  )
}

const GiftRow = memo(function GiftRow({ gift, onOpen }: { gift: Gift; onOpen: (gift: Gift) => void }) {
  return (
    <li className="entry-item">
      <button type="button" className="entry-row" onClick={() => onOpen(gift)}>
        <div className="entry-row-main">
          <span className="entry-date">
            {gift.recipient || (gift.kind === 'tithing' ? 'Tithing' : 'Donation')}
          </span>
          <span className="entry-range">{formatLocalDate(gift.date)}</span>
          {gift.note && <span className="entry-note">{gift.note}</span>}
        </div>
        <div className="entry-row-meta">
          <span className="entry-hours">{formatMoney(gift.amount)}</span>
          <span className={`entry-badge is-gift-${gift.kind}`}>
            {gift.kind === 'tithing' ? 'Tithing' : 'Donation'}
          </span>
        </div>
      </button>
    </li>
  )
})

type GiftEditorProps = {
  gift: Gift | null
  defaultKind: GiftKind
  recipients: string[]
  /** Throws on invalid input. */
  onSave: (input: GiftInput) => void
  onDelete?: () => void
  onCancel: () => void
}

/** Holds its own draft so typing doesn't re-render the whole list. */
function GiftEditor({ gift, defaultKind, recipients, onSave, onDelete, onCancel }: GiftEditorProps) {
  const [draft, setDraft] = useState<Draft>(() =>
    gift
      ? {
          kind: gift.kind,
          date: gift.date,
          amountText: String(gift.amount),
          recipient: gift.recipient ?? '',
          note: gift.note ?? '',
          taxDeductible: Boolean(gift.taxDeductible),
        }
      : { kind: defaultKind, date: todayLocal(), amountText: '', recipient: '', note: '', taxDeductible: false },
  )
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    try {
      if (draft.amountText.trim() === '') throw new Error('Enter an amount')
      onSave({
        kind: draft.kind,
        date: draft.date,
        amount: Number(draft.amountText),
        recipient: draft.recipient,
        note: draft.note,
        taxDeductible: draft.taxDeductible,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save')
    }
  }

  return (
    <div className="entry-editor is-opening">
      <h3>{gift ? 'Edit giving' : 'Add giving'}</h3>
      <fieldset className="field">
        <legend>Type</legend>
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
              className={`chip ${draft.kind === value ? 'is-active' : ''}`}
              onClick={() => setDraft((d) => ({ ...d, kind: value }))}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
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
              autoFocus
              value={draft.amountText}
              onChange={(e) => setDraft((d) => ({ ...d, amountText: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save()
              }}
            />
          </div>
        </label>
        <label className="field">
          <span>Date</span>
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
          />
        </label>
      </div>
      <label className="field">
        <span>{draft.kind === 'tithing' ? 'Paid to (optional)' : 'Organization or cause'}</span>
        <input
          type="text"
          list="giving-recipients"
          placeholder={draft.kind === 'tithing' ? 'Ward, church…' : 'Food bank, missionary fund…'}
          value={draft.recipient}
          onChange={(e) => setDraft((d) => ({ ...d, recipient: e.target.value }))}
        />
        <datalist id="giving-recipients">
          {recipients.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </label>
      <label className="field">
        <span>Note</span>
        <input
          type="text"
          placeholder="Fast offering, receipt #…"
          value={draft.note}
          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
        />
      </label>
      <label className="field checkbox-field">
        <input
          type="checkbox"
          checked={draft.taxDeductible}
          onChange={(e) => setDraft((d) => ({ ...d, taxDeductible: e.target.checked }))}
        />
        <span>Tax-deductible</span>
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
