import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccountPanel } from './components/AccountPanel'
import { BankSummary } from './components/BankSummary'
import { ClockButton } from './components/ClockButton'
import { CsvImportDialog } from './components/CsvImportDialog'
import { EntryList } from './components/EntryList'
import { FinanceSettingsPanel } from './components/FinanceSettingsPanel'
import { GivingView } from './components/GivingView'
import { IncomeView, type SourceSummary } from './components/IncomeView'
import { JobSwitcher } from './components/JobSwitcher'
import { SettingsPanel } from './components/SettingsPanel'
import { TithingCard } from './components/TithingCard'
import { TotalsView } from './components/TotalsView'
import { YearPicker } from './components/YearPicker'
import {
  allIncomeRows,
  computeTithing,
  giftsToCsv,
  hoursSourceId,
  incomeToCsv,
  sumAmounts,
  yearsWithData,
} from './lib/finance'
import {
  createId,
  downloadCsv,
  entriesToCsv,
  filterEntries,
} from './lib/time'
import { useCloudSync } from './lib/cloudSync'
import {
  addGift,
  addIncomeEntry,
  addIncomeSource,
  addJob,
  addManualEntry,
  cashOut,
  cashOutPartial,
  clockIn,
  clearLocalState,
  clockOut,
  deleteEntry,
  deleteGift,
  deleteIncomeEntry,
  deleteIncomeSource,
  deleteJob,
  importGifts,
  importIncome,
  getActiveJob,
  getLastPayoutAt,
  getOpenEntry,
  getUnpaidAmount,
  getUnpaidEntries,
  getUnpaidHours,
  loadState,
  nextJobName,
  normalizeFinance,
  renameIncomeSource,
  renameJob,
  saveState,
  hydrateState,
  switchJob,
  updateEntry,
  updateFinanceSettings,
  updateGift,
  updateIncomeEntry,
  updateSettings,
} from './store'
import type { AppState, AppView, HistoryFilter } from './types'

const SYNC_LABEL: Record<string, string> = {
  syncing: 'Syncing',
  synced: 'Synced',
  offline: 'Offline',
  error: 'Sync error',
}

const VIEW_KEY = 'hourbank.view'

const VIEWS: [AppView, string][] = [
  ['hours', 'Hours'],
  ['income', 'Income'],
  ['giving', 'Giving'],
  ['totals', 'Totals'],
]

function loadView(): AppView {
  try {
    const raw = localStorage.getItem(VIEW_KEY)
    return raw === 'income' || raw === 'giving' || raw === 'totals' ? raw : 'hours'
  } catch {
    return 'hours'
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [view, setView] = useState<AppView>(() => loadView())
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [filter, setFilter] = useState<HistoryFilter>('period')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [financeSettingsOpen, setFinanceSettingsOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [flashKey, setFlashKey] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const cloud = useCloudSync(state, setState)

  useEffect(() => {
    const next = hydrateState(state)
    saveState(next)
    if (next !== state) {
      setState(next)
    }
  }, [state])

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view)
    } catch {
      // ignore
    }
  }, [view])

  const current = useMemo(() => hydrateState(state), [state])
  const job = getActiveJob(current)
  const openEntry = getOpenEntry(job.entries)
  const unpaidHours = getUnpaidHours(job.entries)
  const unpaidAmount = getUnpaidAmount(job.entries, job.settings.hourlyRate)
  const lastPayoutAt = getLastPayoutAt(job.payouts)

  const visibleEntries = useMemo(
    () => filterEntries(job.entries, filter, lastPayoutAt),
    [job.entries, filter, lastPayoutAt],
  )

  // ----- Income & giving -----
  const finance = normalizeFinance(current.finance)
  const incomeRows = useMemo(() => allIncomeRows(finance, current.jobs), [finance, current.jobs])
  const tithe = useMemo(
    () => computeTithing(incomeRows, finance.gifts, finance.settings.titheRate),
    [incomeRows, finance.gifts, finance.settings.titheRate],
  )
  const years = useMemo(
    () => yearsWithData([...incomeRows.map((r) => r.date), ...finance.gifts.map((g) => g.date)]),
    [incomeRows, finance.gifts],
  )
  const yearTithed = sumAmounts(
    finance.gifts.filter((g) => g.kind === 'tithing' && g.date.startsWith(`${year}-`)),
  )
  const sources = useMemo<SourceSummary[]>(() => {
    const manual = finance.sources.map((s) => ({ id: s.id, name: s.name, fromHours: false }))
    if (!finance.settings.includeHoursPayouts) return manual
    const hours = current.jobs
      .filter((j) => j.payouts.length > 0)
      .map((j) => ({ id: hoursSourceId(j.id), name: j.name, fromHours: true }))
    return [...hours, ...manual]
  }, [finance.sources, finance.settings.includeHoursPayouts, current.jobs])

  const stateRef = useRef(current)
  stateRef.current = current

  /** Applies a change now so validation errors reach the caller. */
  const commit = useCallback((change: (prev: AppState) => AppState) => {
    const next = change(stateRef.current)
    stateRef.current = next
    setState(next)
  }, [])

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
    if (view !== 'hours') return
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
  }, [toggleClock, view])

  const anyModalOpen = settingsOpen || accountOpen || financeSettingsOpen || importOpen

  return (
    <div className="app-shell">
      <div className="ambient" aria-hidden="true" />
      <header className="topbar">
        {view === 'hours' ? (
          <JobSwitcher
            jobs={current.jobs}
            activeJobId={job.id}
            defaultNewName={nextJobName(current.jobs)}
            closed={anyModalOpen}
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
        ) : view === 'totals' ? (
          <span className="topbar-title">All time</span>
        ) : (
          <YearPicker year={year} years={years} onChange={setYear} />
        )}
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
          {view === 'hours' ? (
            <button
              type="button"
              className="btn btn-ghost settings-trigger"
              onClick={() => setSettingsOpen(true)}
            >
              Rate & goal
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost settings-trigger"
              onClick={() => setFinanceSettingsOpen(true)}
            >
              Tithe {finance.settings.titheRate}%
            </button>
          )}
        </div>
      </header>

      <nav className="view-tabs" aria-label="Sections">
        {VIEWS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`view-tab ${view === value ? 'is-active' : ''}`}
            aria-current={view === value ? 'page' : undefined}
            onClick={() => setView(value)}
          >
            {label}
            {value !== 'hours' && tithe.owed > 0 && value === 'giving' && (
              <span className="view-tab-dot" aria-label="Tithing owed" />
            )}
          </button>
        ))}
      </nav>

      <main className="app-main">
        {view === 'hours' && (
          <>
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
                  commit((prev) => cashOut(prev))
                  showToast('Cashed out — bank cleared')
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not cash out')
                }
              }}
              onPartialCashOut={(hours) => {
                try {
                  commit((prev) => cashOutPartial(prev, hours))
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
          </>
        )}

        {(view === 'income' || view === 'giving') && (
          <TithingCard
            tithe={tithe}
            year={year}
            yearTithed={yearTithed}
            onRecord={(input) => {
              commit((prev) => addGift(prev, input))
              showToast('Tithing recorded')
            }}
          />
        )}

        {view === 'income' && (
          <IncomeView
            year={year}
            rows={incomeRows}
            sources={sources}
            tithe={tithe}
            onOpenHours={() => {
              setView('hours')
              showToast('Hours cash-outs are edited on the Hours tab')
            }}
            onAddSource={(name) => {
              const source = { id: createId(), name }
              commit((prev) => addIncomeSource(prev, source))
              showToast('Source added')
              return source
            }}
            onRenameSource={(id, name) => {
              commit((prev) => renameIncomeSource(prev, id, name))
              showToast('Source renamed')
            }}
            onDeleteSource={(id) => {
              commit((prev) => deleteIncomeSource(prev, id))
              showToast('Source deleted')
            }}
            onSaveEntry={(id, input, newSourceName) => {
              commit((prev) => {
                let next = prev
                let sourceId = input.sourceId
                if (newSourceName !== undefined) {
                  sourceId = createId()
                  next = addIncomeSource(next, { id: sourceId, name: newSourceName })
                }
                const entry = { ...input, sourceId }
                return id ? updateIncomeEntry(next, id, entry) : addIncomeEntry(next, entry)
              })
              const entryYear = Number(input.date.slice(0, 4))
              if (entryYear !== year) setYear(entryYear)
              showToast(id ? 'Income updated' : 'Income added')
            }}
            onDeleteEntry={(id) => {
              commit((prev) => deleteIncomeEntry(prev, id))
              showToast('Income deleted')
            }}
            onImport={() => setImportOpen(true)}
            onExport={(rows) => {
              downloadCsv(`hourbank-income-${year}.csv`, incomeToCsv(rows, tithe))
              showToast('CSV downloaded')
            }}
          />
        )}

        {view === 'giving' && (
          <GivingView
            year={year}
            gifts={finance.gifts}
            onSave={(id, input) => {
              commit((prev) => (id ? updateGift(prev, id, input) : addGift(prev, input)))
              const giftYear = Number(input.date.slice(0, 4))
              if (giftYear !== year) setYear(giftYear)
              showToast(id ? 'Giving updated' : 'Giving added')
            }}
            onDelete={(id) => {
              commit((prev) => deleteGift(prev, id))
              showToast('Giving deleted')
            }}
            onImport={() => setImportOpen(true)}
            onExport={(gifts) => {
              downloadCsv(`hourbank-giving-${year}.csv`, giftsToCsv(gifts))
              showToast('CSV downloaded')
            }}
          />
        )}

        {view === 'totals' && (
          <TotalsView
            incomeRows={incomeRows}
            gifts={finance.gifts}
            sourceNames={sources.map((s) => s.name)}
            onOpenYear={(y) => {
              setYear(y)
              setView('income')
            }}
          />
        )}
      </main>

      <SettingsPanel
        jobName={job.name}
        settings={job.settings}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => setState((prev) => updateSettings(prev, next))}
      />

      <CsvImportDialog
        open={importOpen && (view === 'income' || view === 'giving')}
        kind={view === 'income' ? 'income' : 'giving'}
        gifts={finance.gifts}
        incomeEntries={finance.entries}
        sources={finance.sources}
        onClose={() => setImportOpen(false)}
        onImportGifts={(inputs) => {
          commit((prev) => importGifts(prev, inputs))
          showToast(`Imported ${inputs.length} ${inputs.length === 1 ? 'entry' : 'entries'}`)
        }}
        onImportIncome={(newSources, inputs) => {
          commit((prev) => importIncome(prev, newSources, inputs))
          showToast(`Imported ${inputs.length} ${inputs.length === 1 ? 'entry' : 'entries'}`)
        }}
      />

      <FinanceSettingsPanel
        open={financeSettingsOpen}
        settings={finance.settings}
        onClose={() => setFinanceSettingsOpen(false)}
        onSave={(next) => {
          commit((prev) => updateFinanceSettings(prev, next))
          showToast('Settings saved')
        }}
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
