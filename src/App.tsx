import { useCallback, useEffect, useMemo, useState } from 'react'
import { BankSummary } from './components/BankSummary'
import { ClockButton } from './components/ClockButton'
import { EntryList } from './components/EntryList'
import { SettingsPanel } from './components/SettingsPanel'
import {
  downloadCsv,
  entriesToCsv,
  filterEntries,
} from './lib/time'
import {
  addManualEntry,
  cashOut,
  clockIn,
  clockOut,
  deleteEntry,
  getLastPayoutAt,
  getOpenEntry,
  getUnpaidAmount,
  getUnpaidEntries,
  getUnpaidHours,
  loadState,
  saveState,
  updateEntry,
  updateSettings,
} from './store'
import type { AppState, HistoryFilter } from './types'

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [filter, setFilter] = useState<HistoryFilter>('period')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [flashKey, setFlashKey] = useState(0)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    saveState(state)
  }, [state])

  const openEntry = getOpenEntry(state.entries)
  const unpaidHours = getUnpaidHours(state.entries)
  const unpaidAmount = getUnpaidAmount(state.entries, state.settings.hourlyRate)
  const lastPayoutAt = getLastPayoutAt(state.payouts)

  const visibleEntries = useMemo(
    () => filterEntries(state.entries, filter, lastPayoutAt),
    [state.entries, filter, lastPayoutAt],
  )

  const showToast = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(null), 2200)
  }, [])

  const toggleClock = useCallback(() => {
    setState((prev) => {
      const open = getOpenEntry(prev.entries)
      return open ? clockOut(prev) : clockIn(prev)
    })
    setFlashKey((k) => k + 1)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return
      const target = event.target as HTMLElement | null
      if (!target) return
      const tag = target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return
      }
      event.preventDefault()
      toggleClock()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleClock])

  return (
    <div className="app-shell">
      <div className="ambient" aria-hidden="true" />
      <header className="topbar">
        <button
          type="button"
          className="btn btn-ghost settings-trigger"
          onClick={() => setSettingsOpen(true)}
        >
          Rate & goal
        </button>
      </header>

      <main className="app-main">
        <ClockButton openEntry={openEntry} onToggle={toggleClock} flashKey={flashKey} />

        <BankSummary
          unpaidHours={unpaidHours}
          unpaidAmount={unpaidAmount}
          goalHours={state.settings.payoutGoalHours}
          hasOpenShift={Boolean(openEntry)}
          canCashOut={getUnpaidEntries(state.entries).length > 0}
          onCashOut={() => {
            try {
              setState((prev) => cashOut(prev))
              showToast('Cashed out — bank cleared')
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not cash out')
            }
          }}
        />

        <EntryList
          entries={visibleEntries}
          filter={filter}
          onFilterChange={setFilter}
          onAdd={(start, end, note) => {
            setState((prev) => addManualEntry(prev, start, end, note))
            showToast('Time added')
          }}
          onUpdate={(id, start, end, note) => {
            setState((prev) => updateEntry(prev, id, { start, end, note }))
            showToast('Entry updated')
          }}
          onDelete={(id) => {
            setState((prev) => deleteEntry(prev, id))
            showToast('Entry deleted')
          }}
          onExport={() => {
            const csv = entriesToCsv(visibleEntries)
            downloadCsv(`hourbank-${filter}.csv`, csv)
            showToast('CSV downloaded')
          }}
        />
      </main>

      <SettingsPanel
        settings={state.settings}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => setState((prev) => updateSettings(prev, next))}
      />

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
