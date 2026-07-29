import { useEffect, useState } from 'react'
import { entryDurationMs, formatElapsed } from '../lib/time'
import type { TimeEntry } from '../types'

type ClockButtonProps = {
  openEntry: TimeEntry | undefined
  onToggle: () => void
  flashKey: number
}

export function ClockButton({ openEntry, onToggle, flashKey }: ClockButtonProps) {
  const clockedIn = Boolean(openEntry)
  const [now, setNow] = useState(() => Date.now())
  const [pressed, setPressed] = useState(false)
  const [flash, setFlash] = useState<'in' | 'out' | null>(null)

  useEffect(() => {
    if (!clockedIn) return
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [clockedIn])

  useEffect(() => {
    if (flashKey === 0) return
    setFlash(clockedIn ? 'in' : 'out')
    const id = window.setTimeout(() => setFlash(null), 700)
    return () => window.clearTimeout(id)
  }, [flashKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const elapsed = openEntry ? entryDurationMs(openEntry, now) : 0
  const longShift = clockedIn && elapsed > 12 * 60 * 60 * 1000

  return (
    <div className="clock-stage">
      <p className="clock-brand">Hourbank</p>
      <button
        type="button"
        className={`clock-button ${clockedIn ? 'is-out' : 'is-in'} ${pressed ? 'is-pressed' : ''} ${flash ? `flash-${flash}` : ''}`}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        onClick={onToggle}
        aria-label={clockedIn ? 'Clock out' : 'Clock in'}
      >
        <span className="clock-button-label">{clockedIn ? 'Clock out' : 'Clock in'}</span>
        <span className="clock-button-hint">{clockedIn ? 'Tap to end shift' : 'Tap to start shift'}</span>
      </button>

      <div className={`clock-timer ${clockedIn ? 'is-live' : ''}`} aria-live="polite">
        {clockedIn ? formatElapsed(elapsed) : '00:00:00'}
      </div>

      {longShift && (
        <p className="clock-warning">Still clocked in for over 12 hours — did you forget to clock out?</p>
      )}

      {flash && (
        <p className="clock-flash" key={flashKey}>
          {flash === 'in' ? 'You\'re on the clock' : 'Shift saved'}
        </p>
      )}
    </div>
  )
}
