import { useEffect, useState } from 'react'
import type { Settings } from '../types'

type SettingsPanelProps = {
  jobName: string
  settings: Settings
  open: boolean
  onClose: () => void
  onSave: (settings: Settings) => void
}

type GoalPreset = 15 | 20 | 'custom'

type Draft = {
  rateText: string
  goalPreset: GoalPreset
  customGoalText: string
}

function toDraft(settings: Settings): Draft {
  const goal = settings.payoutGoalHours
  if (goal === 15 || goal === 20) {
    return {
      rateText: String(settings.hourlyRate),
      goalPreset: goal,
      customGoalText: '',
    }
  }
  return {
    rateText: String(settings.hourlyRate),
    goalPreset: 'custom',
    customGoalText: String(goal),
  }
}

export function SettingsPanel({ jobName, settings, open, onClose, onSave }: SettingsPanelProps) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setDraft(toDraft(settings))
    setError(null)
  }, [open, settings])

  if (!open) return null

  const cancel = () => {
    setDraft(toDraft(settings))
    setError(null)
    onClose()
  }

  const save = () => {
    const rate = Number(draft.rateText)
    if (draft.rateText.trim() === '' || Number.isNaN(rate) || rate < 0) {
      setError('Enter a valid hourly rate (0 or higher).')
      return
    }

    let payoutGoalHours: number
    if (draft.goalPreset === 15 || draft.goalPreset === 20) {
      payoutGoalHours = draft.goalPreset
    } else {
      const goal = Number(draft.customGoalText)
      if (draft.customGoalText.trim() === '' || Number.isNaN(goal) || goal <= 0) {
        setError('Enter a custom cash-out goal greater than 0.')
        return
      }
      payoutGoalHours = goal
    }

    onSave({
      hourlyRate: Math.round(rate * 100) / 100,
      payoutGoalHours,
    })
    setError(null)
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={cancel} role="presentation">
      <div
        className="modal-sheet"
        role="dialog"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="settings-title">Rate & goal</h2>
            <p className="settings-job-label">{jobName}</p>
          </div>
        </div>

        <label className="field">
          <span>Hourly rate</span>
          <div className="field-inline">
            <span className="field-prefix">$</span>
            <input
              type="number"
              min={0}
              step={0.01}
              inputMode="decimal"
              value={draft.rateText}
              onChange={(e) => {
                setError(null)
                setDraft((d) => ({ ...d, rateText: e.target.value }))
              }}
            />
            <span className="field-suffix">/ hr</span>
          </div>
        </label>

        <fieldset className="field">
          <legend>Cash-out goal</legend>
          <div className="chip-row">
            {[15, 20].map((hours) => (
              <button
                key={hours}
                type="button"
                className={`chip ${draft.goalPreset === hours ? 'is-active' : ''}`}
                onClick={() => {
                  setError(null)
                  setDraft((d) => ({
                    ...d,
                    goalPreset: hours as 15 | 20,
                    customGoalText: '',
                  }))
                }}
              >
                {hours} hrs
              </button>
            ))}
            <button
              type="button"
              className={`chip ${draft.goalPreset === 'custom' ? 'is-active' : ''}`}
              onClick={() => {
                setError(null)
                setDraft((d) => ({ ...d, goalPreset: 'custom' }))
              }}
            >
              Custom
            </button>
          </div>
          {draft.goalPreset === 'custom' && (
            <input
              className="field-input-spaced"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              placeholder="Hours"
              value={draft.customGoalText}
              onChange={(e) => {
                setError(null)
                setDraft((d) => ({
                  ...d,
                  customGoalText: e.target.value,
                }))
              }}
            />
          )}
        </fieldset>

        {error && <p className="form-error">{error}</p>}

        <div className="settings-actions">
          <button type="button" className="btn btn-ghost" onClick={cancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
