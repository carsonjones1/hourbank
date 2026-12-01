import { useEffect, useState } from 'react'
import type { FinanceSettings } from '../types'

type FinanceSettingsPanelProps = {
  open: boolean
  settings: FinanceSettings
  onClose: () => void
  onSave: (settings: FinanceSettings) => void
}

export function FinanceSettingsPanel({ open, settings, onClose, onSave }: FinanceSettingsPanelProps) {
  const [rateText, setRateText] = useState(String(settings.titheRate))
  const [includeHours, setIncludeHours] = useState(settings.includeHoursPayouts)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setRateText(String(settings.titheRate))
    setIncludeHours(settings.includeHoursPayouts)
    setError(null)
  }, [open, settings])

  if (!open) return null

  const save = () => {
    const rate = Number(rateText)
    if (rateText.trim() === '' || Number.isNaN(rate) || rate < 0 || rate > 100) {
      setError('Enter a tithe rate between 0 and 100.')
      return
    }
    onSave({ titheRate: Math.round(rate * 100) / 100, includeHoursPayouts: includeHours })
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-sheet"
        role="dialog"
        aria-labelledby="finance-settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="finance-settings-title">Income settings</h2>
        </div>

        <label className="field">
          <span>Tithe rate</span>
          <div className="field-inline">
            <input
              type="number"
              min={0}
              max={100}
              step={0.5}
              inputMode="decimal"
              value={rateText}
              onChange={(e) => {
                setError(null)
                setRateText(e.target.value)
              }}
            />
            <span className="field-suffix">%</span>
          </div>
        </label>

        <label className="field checkbox-field">
          <input
            type="checkbox"
            checked={includeHours}
            onChange={(e) => setIncludeHours(e.target.checked)}
          />
          <span>Count Hours cash-outs as income</span>
        </label>
        <p className="settings-hint">
          Each cash-out on the Hours tab shows up as income under that job’s name. Turn this off if
          you’d rather log those paychecks yourself (for example, the actual deposit amount).
        </p>

        {error && <p className="form-error">{error}</p>}

        <div className="settings-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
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
