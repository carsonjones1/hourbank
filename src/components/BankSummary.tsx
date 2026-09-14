import { useEffect, useRef, useState } from 'react'
import { formatHours, formatMoney } from '../lib/time'

type BankSummaryProps = {
  jobId: string
  unpaidHours: number
  unpaidAmount: number
  hourlyRate: number
  goalHours: number
  hasOpenShift: boolean
  canCashOut: boolean
  onCashOut: () => void
  onPartialCashOut: (hours: number) => void
}

type ConfirmMode = 'all' | 'partial' | null

function useAnimatedNumber(value: number, duration = 450): number {
  const [display, setDisplay] = useState(value)
  const displayRef = useRef(value)
  const frameRef = useRef<number | null>(null)

  useEffect(() => {
    const from = displayRef.current
    const to = value
    if (from === to) return

    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const next = from + (to - from) * eased
      displayRef.current = next
      setDisplay(next)
      if (t < 1) frameRef.current = requestAnimationFrame(tick)
    }
    frameRef.current = requestAnimationFrame(tick)
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current)
    }
  }, [value, duration])

  return display
}

function parseHours(text: string): number | null {
  const hours = Number(text)
  if (text.trim() === '' || Number.isNaN(hours)) return null
  return Math.round(hours * 100) / 100
}

export function BankSummary({
  jobId,
  unpaidHours,
  unpaidAmount,
  hourlyRate,
  goalHours,
  hasOpenShift,
  canCashOut,
  onCashOut,
  onPartialCashOut,
}: BankSummaryProps) {
  const animatedHours = useAnimatedNumber(unpaidHours)
  const animatedAmount = useAnimatedNumber(unpaidAmount)
  const [confirming, setConfirming] = useState<ConfirmMode>(null)
  const [hoursText, setHoursText] = useState('')
  const hoursInputRef = useRef<HTMLInputElement>(null)
  const progress = Math.min(100, goalHours > 0 ? (unpaidHours / goalHours) * 100 : 0)

  useEffect(() => {
    setConfirming(null)
    setHoursText('')
  }, [jobId])

  useEffect(() => {
    if (confirming !== 'partial') return
    hoursInputRef.current?.focus()
    hoursInputRef.current?.select()
  }, [confirming])

  const partialHours = parseHours(hoursText)
  const partialAmount =
    partialHours !== null ? Math.round(partialHours * hourlyRate * 100) / 100 : null
  const remainingHours =
    partialHours !== null ? Math.round((unpaidHours - partialHours) * 100) / 100 : null
  const remainingAmount =
    remainingHours !== null ? Math.round(remainingHours * hourlyRate * 100) / 100 : null

  let partialError: string | null = null
  if (hoursText.trim() !== '') {
    if (partialHours === null) partialError = 'Enter a valid number of hours.'
    else if (partialHours <= 0) partialError = 'Enter hours greater than 0.'
    else if (partialHours > unpaidHours) partialError = 'Cannot cash out more than unpaid hours.'
  }

  const canConfirmPartial = partialHours !== null && partialError === null && !hasOpenShift

  const closeConfirm = () => {
    setConfirming(null)
    setHoursText('')
  }

  const handleCashOutAll = () => {
    if (hasOpenShift) return
    onCashOut()
    closeConfirm()
  }

  const handlePartialCashOut = () => {
    if (!canConfirmPartial || partialHours === null) return
    onPartialCashOut(partialHours)
    closeConfirm()
  }

  return (
    <section className="bank-summary" aria-label="Unpaid hours bank">
      <div className="bank-figures">
        <div className="bank-stat">
          <span className="bank-label">Unpaid hours</span>
          <span className="bank-value">{formatHours(animatedHours)}</span>
        </div>
        <div className="bank-stat">
          <span className="bank-label">Unpaid amount</span>
          <span className="bank-value">{formatMoney(animatedAmount)}</span>
        </div>
      </div>

      <div className="bank-goal">
        <div className="bank-goal-meta">
          <span>Toward cash-out goal</span>
          <span>
            {formatHours(unpaidHours, 1)} / {formatHours(goalHours, 0)} hrs
          </span>
        </div>
        <div className="bank-goal-track" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className="bank-goal-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {confirming === null ? (
        <div className="bank-cashout-row">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!canCashOut}
            onClick={() => setConfirming('all')}
          >
            Cash out
          </button>
          <button
            type="button"
            className="btn btn-ghost bank-partial-trigger"
            disabled={!canCashOut}
            onClick={() => {
              setHoursText('')
              setConfirming('partial')
            }}
          >
            Partial cash out
          </button>
        </div>
      ) : confirming === 'all' ? (
        <div className="bank-confirm">
          {hasOpenShift ? (
            <p className="bank-confirm-text">Clock out before cashing out.</p>
          ) : (
            <p className="bank-confirm-text">
              Mark {formatHours(unpaidHours)} hrs ({formatMoney(unpaidAmount)}) as paid?
            </p>
          )}
          <div className="bank-confirm-actions">
            <button type="button" className="btn btn-ghost" onClick={closeConfirm}>
              Cancel
            </button>
            {!hasOpenShift && (
              <button type="button" className="btn btn-primary" onClick={handleCashOutAll}>
                Confirm
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bank-confirm">
          {hasOpenShift ? (
            <p className="bank-confirm-text">Clock out before cashing out.</p>
          ) : (
            <>
              <label className="field">
                <span>Hours to cash out</span>
                <div className="field-inline">
                  <input
                    ref={hoursInputRef}
                    type="number"
                    min={0.25}
                    step={0.25}
                    max={unpaidHours}
                    inputMode="decimal"
                    placeholder={formatHours(unpaidHours)}
                    value={hoursText}
                    onChange={(event) => setHoursText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        handlePartialCashOut()
                      }
                    }}
                  />
                  <span className="field-suffix">hrs</span>
                </div>
              </label>
              {partialHours !== null && !partialError ? (
                <p className="bank-confirm-text">
                  {remainingHours === 0
                    ? `Pays ${formatMoney(partialAmount ?? 0)} — this clears the bank.`
                    : `Pays ${formatMoney(partialAmount ?? 0)}. ${formatHours(remainingHours ?? 0)} hrs (${formatMoney(remainingAmount ?? 0)}) stay unpaid.`}
                </p>
              ) : (
                <p className="bank-confirm-text">
                  Enter hours and we’ll calculate the amount at {formatMoney(hourlyRate)}/hr.
                </p>
              )}
              {partialError && <p className="form-error">{partialError}</p>}
            </>
          )}
          <div className="bank-confirm-actions">
            <button type="button" className="btn btn-ghost" onClick={closeConfirm}>
              Cancel
            </button>
            {!hasOpenShift && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canConfirmPartial}
                onClick={handlePartialCashOut}
              >
                Confirm
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
