import { useCallback, useEffect, useMemo, useState } from 'react'
import { AccountPanel } from './components/AccountPanel'
import { BankSummary } from './components/BankSummary'
import { ClockButton } from './components/ClockButton'
import { EntryList } from './components/EntryList'
import { JobSwitcher } from './components/JobSwitcher'
import { SettingsPanel } from './components/SettingsPanel'
import {
  downloadCsv,
  entriesToCsv,
  filterEntries,
} from './lib/time'
import { useCloudSync } from './lib/cloudSync'
import {
  addJob,
  addManualEntry,
  cashOut,
  cashOutPartial,
  clockIn,
  clearLocalState,
  clockOut,
  deleteEntry,
  deleteJob,
  getActiveJob,
  getLastPayoutAt,
  getOpenEntry,
  getUnpaidAmount,
  getUnpaidEntries,
  getUnpaidHours,
  loadState,
  nextJobName,
  renameJob,
  saveState,
  hydrateState,
  switchJob,
  updateEntry,
  updateSettings,
} from './store'
import type { AppState, HistoryFilter } from './types'

const SYNC_LABEL: Record<string, string> = {
  syncing: 'Syncing',
  synced: 'Synced',
  offline: 'Offline',
  error: 'Sync error',
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [filter, setFilter] = useState<HistoryFilter>('period')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [flashKey, setFlashKey] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const cloud = useCloudSync(state, setState)

  useEffect(() => {
    const next = hydrateState(state)
    saveState(next)
    if (!Array.isArray((state as { jobs?: unknown }).jobs)) {
      setState(next)
    }
  }, [state])

  const current = Array.isArray(state.jobs) && state.jobs.length > 0 ? state : hydrateState(state)
  const job = getActiveJob(current)
  const openEntry = getOpenEntry(job.entries)
  const unpaidHours = getUnpaidHours(job.entries)
  const unpaidAmount = getUnpaidAmount(job.entries, job.settings.hourlyRate)
  const lastPayoutAt = getLastPayoutAt(job.payouts)

  const visibleEntries = useMemo(
    () => filterEntries(job.entries, filter, lastPayoutAt),
    [job.entries, filter, lastPayoutAt],
  )

  const showToast = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(null), 2200)
  }, [])

  const toggleClock = useCallback(() => {
    setState((prev) => {
      const open = getOpenEntry(getActiveJob(prev).entries)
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
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable ||
        target.closest('.job-switcher')
      ) {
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
        <JobSwitcher
          jobs={current.jobs}
          activeJobId={job.id}
          defaultNewName={nextJobName(current.jobs)}
          closed={settingsOpen || accountOpen}
          onSwitch={(jobId) => setState((prev) => switchJob(prev, jobId))}
          onAdd={(name) => {
            setState((prev) => addJob(prev, name))
            showToast('Job added')
          }}
          onRename={(jobId, name) => {
            setState((prev) => renameJob(prev, jobId, name))
            showToast('Job renamed')
          }}
          onDelete={(jobId) => {
            setState((prev) => deleteJob(prev, jobId))
            showToast('Job deleted')
          }}
        />
        <div className="topbar-actions">
          {cloud.enabled && cloud.authReady && (
            <button
              type="button"
              className="btn btn-ghost account-trigger"
              onClick={() => setAccountOpen(true)}
              aria-label={cloud.user ? `Account: ${cloud.status}` : 'Sign in'}
              title={cloud.user ? cloud.user.email : 'Sign in to sync across devices'}
            >
              <span className={`sync-dot is-${cloud.status}`} aria-hidden="true" />
              {cloud.user ? SYNC_LABEL[cloud.status] : 'Sign in'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost settings-trigger"
            onClick={() => setSettingsOpen(true)}
          >
            Rate & goal
          </button>
        </div>
      </header>

      <main className="app-main">
        <ClockButton openEntry={openEntry} onToggle={toggleClock} flashKey={flashKey} />

        <BankSummary
          jobId={job.id}
          unpaidHours={unpaidHours}
          unpaidAmount={unpaidAmount}
          hourlyRate={job.settings.hourlyRate}
          goalHours={job.settings.payoutGoalHours}
          hasOpenShift={Boolean(openEntry)}
          canCashOut={getUnpaidEntries(job.entries).length > 0}
          onCashOut={() => {
            try {
              setState((prev) => cashOut(prev))
              showToast('Cashed out — bank cleared')
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not cash out')
            }
          }}
          onPartialCashOut={(hours) => {
            try {
              setState((prev) => cashOutPartial(prev, hours))
              showToast(`Cashed out ${hours} hrs`)
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not cash out')
            }
          }}
        />

        <EntryList
          jobId={job.id}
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
            const slug = job.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'job'
            downloadCsv(`hourbank-${slug}-${filter}.csv`, csv)
            showToast('CSV downloaded')
          }}
        />
      </main>

      <SettingsPanel
        jobName={job.name}
        settings={job.settings}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => setState((prev) => updateSettings(prev, next))}
      />

      <AccountPanel
        open={accountOpen}
        user={cloud.user}
        status={cloud.status}
        onClose={() => setAccountOpen(false)}
        onSignIn={async (email, password) => {
          await cloud.signIn(email, password)
          showToast('Signed in — syncing')
        }}
        onSignUp={cloud.signUp}
        onSignOut={async () => {
          await cloud.signOut(clearLocalState)
          showToast('Signed out')
        }}
        onSyncNow={() => void cloud.syncNow()}
      />

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
