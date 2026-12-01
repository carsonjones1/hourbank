import { useEffect, useRef, useState } from 'react'
import { todayLocal, type TitheSummary } from '../lib/finance'
import { formatMoney } from '../lib/time'
import type { GiftInput } from '../store'

type TithingCardProps = {
  tithe: TitheSummary
  ratePercent: number
  year: number
  yearIncome: number
  yearTithed: number
  onRecord: (input: GiftInput) => void
}

export function TithingCard({ tithe, ratePercent, year, yearIncome, yearTithed, onRecord }: TithingCardProps) {
  const [open, setOpen] = useState(false)
  const [amountText, setAmountText] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [recipient, setRecipient] = useState('')
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [open])

  const progress =
    tithe.due > 0 ? Math.min(100, (tithe.paid / tithe.due) * 100) : tithe.paid > 0 ? 100 : 0

  const start = () => {
    setAmountText(tithe.owed > 0 ? tithe.owed.toFixed(2) : '')
    setDate(todayLocal())
    setRecipient('')
    setError(null)
    setOpen(true)
  }

  const save = () => {
    try {
      onRecord({
        kind: 'tithing',
        amount: Number(amountText),
        date,
        recipient,
      })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record tithing')
    }
  }

  return (
    <section className="bank-summary tithe-card" aria-label="Tithing">
      <div className="bank-figures">
        <div className="bank-stat">
          <span className="bank-label">Tithing owed</span>
          <span className={`bank-value ${tithe.owed > 0 ? 'is-owed' : 'is-clear'}`}>
            {formatMoney(tithe.owed)}
          </span>
          {tithe.ahead > 0 && (
            <span className="bank-sub">{formatMoney(tithe.ahead)} paid ahead</span>
          )}
          {tithe.owed > 0 && (
            <span className="bank-sub">on {formatMoney(tithe.untithedIncome)} of income</span>
          )}
        </div>
        <div className="bank-stat">
          <span className="bank-label">Tithed in {year}</span>
          <span className="bank-value">{formatMoney(yearTithed)}</span>
          <span className="bank-sub">
            {ratePercent}% of {formatMoney(yearIncome)} income
          </span>
        </div>
      </div>

      <div className="bank-goal">
        <div className="bank-goal-meta">
          <span>All-time tithing paid</span>
          <span>
            {formatMoney(tithe.paid)} / {formatMoney(tithe.due)}
          </span>
        </div>
        <div className="bank-goal-track" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className="bank-goal-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {!open ? (
        <div className="bank-cashout-row">
          <button type="button" className="btn btn-secondary" onClick={start}>
            Record tithing payment
          </button>
        </div>
      ) : (
        <div className="bank-confirm">
          <div className="form-grid">
            <label className="field">
              <span>Amount</span>
              <div className="field-inline">
                <span className="field-prefix">$</span>
                <input
                  ref={inputRef}
                  type="number"
                  min={0.01}
                  step={0.01}
                  inputMode="decimal"
                  value={amountText}
                  onChange={(e) => {
                    setError(null)
                    setAmountText(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') save()
                  }}
                />
              </div>
            </label>
            <label className="field">
              <span>Date</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Paid to (optional)</span>
            <input
              type="text"
              placeholder="Ward, church…"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="bank-confirm-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={save}>
              Save
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
