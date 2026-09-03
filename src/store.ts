import { createId, entryDurationHours } from './lib/time'
import type { AppState, Job, Payout, Settings, TimeEntry } from './types'

const STORAGE_KEY = 'hourbank.v1'

const DEFAULT_SETTINGS: Settings = {
  hourlyRate: 20,
  payoutGoalHours: 15,
}

type LegacyState = {
  entries?: TimeEntry[]
  payouts?: Payout[]
  settings?: Partial<Settings>
}

function createEmptyJob(name: string): Job {
  return {
    id: createId(),
    name,
    entries: [],
    payouts: [],
    settings: { ...DEFAULT_SETTINGS },
  }
}

function normalizeSettings(settings?: Partial<Settings>): Settings {
  return {
    hourlyRate: settings?.hourlyRate ?? DEFAULT_SETTINGS.hourlyRate,
    payoutGoalHours: settings?.payoutGoalHours ?? DEFAULT_SETTINGS.payoutGoalHours,
  }
}

function normalizeJob(raw: Partial<Job>, index: number): Job {
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId(),
    name: raw.name?.trim() || `Job ${index + 1}`,
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    payouts: Array.isArray(raw.payouts) ? raw.payouts : [],
    settings: normalizeSettings(raw.settings),
  }
}

function defaultState(): AppState {
  const job = createEmptyJob('Job 1')
  return { jobs: [job], activeJobId: job.id }
}

function isJobState(raw: unknown): raw is AppState {
  return (
    !!raw &&
    typeof raw === 'object' &&
    Array.isArray((raw as AppState).jobs) &&
    (raw as AppState).jobs.length > 0
  )
}

export function hydrateState(raw: unknown): AppState {
  if (isJobState(raw)) {
    const jobs = raw.jobs.map((job, index) => normalizeJob(job, index))
    const activeJobId = jobs.some((job) => job.id === raw.activeJobId)
      ? raw.activeJobId
      : jobs[0].id
    if (
      jobs.length === raw.jobs.length &&
      jobs.every((job, index) => job === raw.jobs[index]) &&
      activeJobId === raw.activeJobId
    ) {
      return raw
    }
    return { jobs, activeJobId }
  }

  const parsed = (raw ?? {}) as LegacyState
  const job: Job = {
    id: createId(),
    name: 'Job 1',
    entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    payouts: Array.isArray(parsed.payouts) ? parsed.payouts : [],
    settings: normalizeSettings(parsed.settings),
  }
  return { jobs: [job], activeJobId: job.id }
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultState()
    return hydrateState(JSON.parse(raw))
  } catch {
    return defaultState()
  }
}

export function saveState(state: AppState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

function asJobState(state: AppState): AppState {
  return Array.isArray(state.jobs) && state.jobs.length > 0 ? state : hydrateState(state)
}

export function getActiveJob(state: AppState): Job {
  const hydrated = asJobState(state)
  return hydrated.jobs.find((job) => job.id === hydrated.activeJobId) ?? hydrated.jobs[0]
}

function withActiveJob(state: AppState, updater: (job: Job) => Job): AppState {
  const hydrated = asJobState(state)
  const active = hydrated.jobs.find((job) => job.id === hydrated.activeJobId) ?? hydrated.jobs[0]
  return {
    ...hydrated,
    jobs: hydrated.jobs.map((job) => (job.id === active.id ? updater(job) : job)),
  }
}

export function nextJobName(jobs: Job[]): string {
  const used = new Set(jobs.map((job) => job.name))
  let n = jobs.length + 1
  while (used.has(`Job ${n}`)) n += 1
  return `Job ${n}`
}

export function switchJob(state: AppState, jobId: string): AppState {
  const hydrated = asJobState(state)
  if (!hydrated.jobs.some((job) => job.id === jobId)) return hydrated
  return { ...hydrated, activeJobId: jobId }
}

export function addJob(state: AppState, name: string): AppState {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Job name is required')
  const hydrated = asJobState(state)
  const job = createEmptyJob(trimmed)
  return {
    ...hydrated,
    jobs: [...hydrated.jobs, job],
    activeJobId: job.id,
  }
}

export function renameJob(state: AppState, jobId: string, name: string): AppState {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Job name is required')
  const hydrated = asJobState(state)
  return {
    ...hydrated,
    jobs: hydrated.jobs.map((job) =>
      job.id === jobId ? { ...job, name: trimmed } : job,
    ),
  }
}

export function deleteJob(state: AppState, jobId: string): AppState {
  const hydrated = asJobState(state)
  if (hydrated.jobs.length <= 1) {
    throw new Error('Keep at least one job')
  }
  const jobs = hydrated.jobs.filter((job) => job.id !== jobId)
  return {
    ...hydrated,
    jobs,
    activeJobId: hydrated.activeJobId === jobId ? jobs[0].id : hydrated.activeJobId,
  }
}

export function getOpenEntry(entries: TimeEntry[]): TimeEntry | undefined {
  return entries.find((e) => e.end === null)
}

export function getUnpaidEntries(entries: TimeEntry[]): TimeEntry[] {
  return entries.filter((e) => e.end !== null && !e.paidOutAt)
}

export function getUnpaidHours(entries: TimeEntry[]): number {
  const hours = getUnpaidEntries(entries).reduce(
    (sum, entry) => sum + entryDurationHours(entry),
    0,
  )
  return Math.round(hours * 100) / 100
}

export function getUnpaidAmount(entries: TimeEntry[], hourlyRate: number): number {
  return Math.round(getUnpaidHours(entries) * hourlyRate * 100) / 100
}

export function getLastPayoutAt(payouts: Payout[]): string | null {
  if (payouts.length === 0) return null
  return [...payouts].sort(
    (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
  )[0].at
}

export function clockIn(state: AppState): AppState {
  return withActiveJob(state, (job) => {
    if (getOpenEntry(job.entries)) return job
    const entry: TimeEntry = {
      id: createId(),
      start: new Date().toISOString(),
      end: null,
    }
    return { ...job, entries: [entry, ...job.entries] }
  })
}

export function clockOut(state: AppState): AppState {
  return withActiveJob(state, (job) => {
    const open = getOpenEntry(job.entries)
    if (!open) return job
    const end = new Date().toISOString()
    return {
      ...job,
      entries: job.entries.map((e) =>
        e.id === open.id ? { ...e, end } : e,
      ),
    }
  })
}

export function addManualEntry(
  state: AppState,
  start: string,
  end: string,
  note?: string,
): AppState {
  if (new Date(end).getTime() <= new Date(start).getTime()) {
    throw new Error('End time must be after start time')
  }
  return withActiveJob(state, (job) => {
    const entry: TimeEntry = {
      id: createId(),
      start,
      end,
      note: note?.trim() || undefined,
    }
    return {
      ...job,
      entries: [entry, ...job.entries],
    }
  })
}

export function updateEntry(
  state: AppState,
  id: string,
  patch: { start: string; end: string | null; note?: string },
): AppState {
  if (patch.end && new Date(patch.end).getTime() <= new Date(patch.start).getTime()) {
    throw new Error('End time must be after start time')
  }
  return withActiveJob(state, (job) => ({
    ...job,
    entries: job.entries.map((e) =>
      e.id === id
        ? {
            ...e,
            start: patch.start,
            end: patch.end,
            note: patch.note?.trim() || undefined,
          }
        : e,
    ),
  }))
}

export function deleteEntry(state: AppState, id: string): AppState {
  return withActiveJob(state, (job) => ({
    ...job,
    entries: job.entries.filter((e) => e.id !== id),
  }))
}

export function updateSettings(
  state: AppState,
  settings: Partial<Settings>,
): AppState {
  return withActiveJob(state, (job) => ({
    ...job,
    settings: { ...job.settings, ...settings },
  }))
}

export function cashOut(state: AppState): AppState {
  const job = getActiveJob(state)
  if (getOpenEntry(job.entries)) {
    throw new Error('Clock out before cashing out')
  }
  const unpaid = getUnpaidEntries(job.entries)
  if (unpaid.length === 0) {
    throw new Error('No unpaid hours to cash out')
  }
  const at = new Date().toISOString()
  const hours = Math.round(
    unpaid.reduce((sum, e) => sum + entryDurationHours(e), 0) * 100,
  ) / 100
  const rate = job.settings.hourlyRate
  const payout: Payout = {
    id: createId(),
    at,
    hours,
    rate,
    amount: Math.round(hours * rate * 100) / 100,
    entryIds: unpaid.map((e) => e.id),
  }
  return withActiveJob(state, (current) => ({
    ...current,
    payouts: [payout, ...current.payouts],
    entries: current.entries.map((e) =>
      unpaid.some((u) => u.id === e.id) ? { ...e, paidOutAt: at } : e,
    ),
  }))
}
