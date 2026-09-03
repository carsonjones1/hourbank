import { useEffect, useRef, useState } from 'react'
import { formatHours, formatMoney } from '../lib/time'

type BankSummaryProps = {
  jobId: string
  unpaidHours: number
  unpaidAmount: number
  goalHours: number
  hasOpenShift: boolean
  canCashOut: boolean
  onCashOut: () => void
}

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

export function BankSummary({
  jobId,
  unpaidHours,
  unpaidAmount,
  goalHours,
  hasOpenShift,
  canCashOut,
  onCashOut,
}: BankSummaryProps) {
  const animatedHours = useAnimatedNumber(unpaidHours)
  const animatedAmount = useAnimatedNumber(unpaidAmount)
  const [confirming, setConfirming] = useState(false)
  const progress = Math.min(100, goalHours > 0 ? (unpaidHours / goalHours) * 100 : 0)

  useEffect(() => {
    setConfirming(false)
  }, [jobId])

  const handleCashOut = () => {
    if (hasOpenShift) {
      setConfirming(false)
      return
    }
    onCashOut()
    setConfirming(false)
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

      {!confirming ? (
        <button
          type="button"
          className="btn btn-secondary bank-cashout"
          disabled={!canCashOut}
          onClick={() => setConfirming(true)}
        >
          Cash out
        </button>
      ) : (
        <div className="bank-confirm">
          {hasOpenShift ? (
            <p className="bank-confirm-text">Clock out before cashing out.</p>
          ) : (
            <p className="bank-confirm-text">
              Mark {formatHours(unpaidHours)} hrs ({formatMoney(unpaidAmount)}) as paid?
            </p>
          )}
          <div className="bank-confirm-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
              Cancel
            </button>
            {!hasOpenShift && (
              <button type="button" className="btn btn-primary" onClick={handleCashOut}>
                Confirm
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
