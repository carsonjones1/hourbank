import { createId, entryDurationHours, entryDurationMs } from './lib/time'
import type {
  AppState,
  Finance,
  FinanceSettings,
  Gift,
  IncomeEntry,
  IncomeSource,
  Job,
  Payout,
  Settings,
  TimeEntry,
} from './types'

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
  if (
    typeof raw.id === 'string' &&
    raw.id &&
    typeof raw.name === 'string' &&
    raw.name.trim() &&
    Array.isArray(raw.entries) &&
    Array.isArray(raw.payouts) &&
    raw.settings &&
    typeof raw.settings.hourlyRate === 'number' &&
    typeof raw.settings.payoutGoalHours === 'number'
  ) {
    return raw as Job
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId(),
    name: raw.name?.trim() || `Job ${index + 1}`,
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    payouts: Array.isArray(raw.payouts) ? raw.payouts : [],
    settings: normalizeSettings(raw.settings),
  }
}

export const DEFAULT_FINANCE_SETTINGS: FinanceSettings = {
  titheRate: 10,
  includeHoursPayouts: true,
}

export function emptyFinance(): Finance {
  return { sources: [], entries: [], gifts: [], settings: { ...DEFAULT_FINANCE_SETTINGS } }
}

function isFinance(raw: unknown): raw is Finance {
  if (!raw || typeof raw !== 'object') return false
  const f = raw as Finance
  return (
    Array.isArray(f.sources) &&
    Array.isArray(f.entries) &&
    Array.isArray(f.gifts) &&
    !!f.settings &&
    typeof f.settings.titheRate === 'number' &&
    typeof f.settings.includeHoursPayouts === 'boolean'
  )
}

export function normalizeFinance(raw: unknown): Finance {
  if (isFinance(raw)) return raw
  const f = (raw ?? {}) as Partial<Finance>
  return {
    sources: Array.isArray(f.sources) ? f.sources : [],
    entries: Array.isArray(f.entries) ? f.entries : [],
    gifts: Array.isArray(f.gifts) ? f.gifts : [],
    settings: {
      titheRate:
        typeof f.settings?.titheRate === 'number'
          ? f.settings.titheRate
          : DEFAULT_FINANCE_SETTINGS.titheRate,
      includeHoursPayouts:
        typeof f.settings?.includeHoursPayouts === 'boolean'
          ? f.settings.includeHoursPayouts
          : DEFAULT_FINANCE_SETTINGS.includeHoursPayouts,
    },
  }
}

function defaultState(): AppState {
  const job = createEmptyJob('Job 1')
  return { jobs: [job], activeJobId: job.id, finance: emptyFinance() }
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
    const finance = normalizeFinance(raw.finance)
    if (
      jobs.length === raw.jobs.length &&
      jobs.every((job, index) => job === raw.jobs[index]) &&
      activeJobId === raw.activeJobId &&
      finance === raw.finance
    ) {
      return raw
    }
    // Spread raw so fields added by newer versions survive.
    return { ...raw, jobs, activeJobId, finance }
  }

  const parsed = (raw ?? {}) as LegacyState
  const job: Job = {
    id: createId(),
    name: 'Job 1',
    entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    payouts: Array.isArray(parsed.payouts) ? parsed.payouts : [],
    settings: normalizeSettings(parsed.settings),
  }
  return { jobs: [job], activeJobId: job.id, finance: emptyFinance() }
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

export function clearLocalState(): AppState {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  return defaultState()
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

const HOUR_EPS = 0.005

export function cashOutPartial(state: AppState, hoursRequested: number): AppState {
  const job = getActiveJob(state)
  if (getOpenEntry(job.entries)) {
    throw new Error('Clock out before cashing out')
  }

  const hours = Math.round(hoursRequested * 100) / 100
  if (!(hours > 0) || Number.isNaN(hours)) {
    throw new Error('Enter hours greater than 0')
  }

  const unpaid = getUnpaidEntries(job.entries)
  const totalHours = getUnpaidHours(job.entries)
  if (unpaid.length === 0 || totalHours <= 0) {
    throw new Error('No unpaid hours to cash out')
  }
  if (hours > totalHours + HOUR_EPS) {
    throw new Error('Cannot cash out more than unpaid hours')
  }
  if (hours >= totalHours - HOUR_EPS) {
    return cashOut(state)
  }

  const at = new Date().toISOString()
  const rate = job.settings.hourlyRate
  const oldestFirst = [...unpaid].sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
  )

  const fullyPaidIds = new Set<string>()
  const replacements = new Map<string, TimeEntry[]>()
  const paidEntryIds: string[] = []
  let remainingHours = hours

  for (const entry of oldestFirst) {
    if (remainingHours <= HOUR_EPS) break
    if (!entry.end) continue

    const entryHours = entryDurationHours(entry)
    const entryMs = entryDurationMs(entry)

    if (entryHours <= remainingHours + HOUR_EPS) {
      fullyPaidIds.add(entry.id)
      paidEntryIds.push(entry.id)
      remainingHours = Math.round((remainingHours - entryHours) * 100) / 100
      continue
    }

    const paidMs = remainingHours * 60 * 60 * 1000
    if (paidMs >= entryMs - 1000) {
      fullyPaidIds.add(entry.id)
      paidEntryIds.push(entry.id)
      remainingHours = 0
      break
    }

    const splitIso = new Date(new Date(entry.start).getTime() + paidMs).toISOString()
    const paidSlice: TimeEntry = {
      id: createId(),
      start: entry.start,
      end: splitIso,
      note: entry.note,
      paidOutAt: at,
    }
    const unpaidSlice: TimeEntry = {
      id: createId(),
      start: splitIso,
      end: entry.end,
      note: entry.note,
    }
    replacements.set(entry.id, [paidSlice, unpaidSlice])
    paidEntryIds.push(paidSlice.id)
    remainingHours = 0
  }

  if (paidEntryIds.length === 0) {
    throw new Error('Could not cash out those hours')
  }

  const payout: Payout = {
    id: createId(),
    at,
    hours,
    rate,
    amount: Math.round(hours * rate * 100) / 100,
    entryIds: paidEntryIds,
  }

  return withActiveJob(state, (current) => ({
    ...current,
    payouts: [payout, ...current.payouts],
    entries: current.entries.flatMap((entry) => {
      const split = replacements.get(entry.id)
      if (split) return split
      if (fullyPaidIds.has(entry.id)) return [{ ...entry, paidOutAt: at }]
      return [entry]
    }),
  }))
}

// ---------- Income, tithing & giving ----------

function roundCents(n: number): number {
  return Math.round(n * 100) / 100
}

function withFinance(state: AppState, updater: (finance: Finance) => Finance): AppState {
  const hydrated = asJobState(state)
  return { ...hydrated, finance: updater(normalizeFinance(hydrated.finance)) }
}

function requireAmount(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount greater than 0')
  return roundCents(amount)
}

function requireDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Enter a valid date')
  return date
}

export function addIncomeSource(state: AppState, source: IncomeSource): AppState {
  const name = source.name.trim()
  if (!name) throw new Error('Source name is required')
  return withFinance(state, (f) => ({ ...f, sources: [...f.sources, { id: source.id, name }] }))
}

export function renameIncomeSource(state: AppState, id: string, name: string): AppState {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Source name is required')
  return withFinance(state, (f) => ({
    ...f,
    sources: f.sources.map((s) => (s.id === id ? { ...s, name: trimmed } : s)),
  }))
}

/** Removes the source and every income entry recorded under it. */
export function deleteIncomeSource(state: AppState, id: string): AppState {
  return withFinance(state, (f) => ({
    ...f,
    sources: f.sources.filter((s) => s.id !== id),
    entries: f.entries.filter((e) => e.sourceId !== id),
  }))
}

export type IncomeEntryInput = Omit<IncomeEntry, 'id'>

function cleanIncome(input: IncomeEntryInput): IncomeEntryInput {
  if (!input.sourceId) throw new Error('Choose an income source')
  return {
    sourceId: input.sourceId,
    date: requireDate(input.date),
    amount: requireAmount(input.amount),
    note: input.note?.trim() || undefined,
    titheExempt: input.titheExempt || undefined,
  }
}

export function addIncomeEntry(state: AppState, input: IncomeEntryInput): AppState {
  const entry: IncomeEntry = { id: createId(), ...cleanIncome(input) }
  return withFinance(state, (f) => ({ ...f, entries: [entry, ...f.entries] }))
}

export function updateIncomeEntry(state: AppState, id: string, input: IncomeEntryInput): AppState {
  const clean = cleanIncome(input)
  return withFinance(state, (f) => ({
    ...f,
    entries: f.entries.map((e) => (e.id === id ? { id, ...clean } : e)),
  }))
}

export function deleteIncomeEntry(state: AppState, id: string): AppState {
  return withFinance(state, (f) => ({ ...f, entries: f.entries.filter((e) => e.id !== id) }))
}

export type GiftInput = Omit<Gift, 'id'>

function cleanGift(input: GiftInput): GiftInput {
  return {
    kind: input.kind === 'donation' ? 'donation' : 'tithing',
    date: requireDate(input.date),
    amount: requireAmount(input.amount),
    recipient: input.recipient?.trim() || undefined,
    note: input.note?.trim() || undefined,
    taxDeductible: input.taxDeductible || undefined,
  }
}

export function addGift(state: AppState, input: GiftInput): AppState {
  const gift: Gift = { id: createId(), ...cleanGift(input) }
  return withFinance(state, (f) => ({ ...f, gifts: [gift, ...f.gifts] }))
}

export function updateGift(state: AppState, id: string, input: GiftInput): AppState {
  const clean = cleanGift(input)
  return withFinance(state, (f) => ({
    ...f,
    gifts: f.gifts.map((g) => (g.id === id ? { id, ...clean } : g)),
  }))
}

export function deleteGift(state: AppState, id: string): AppState {
  return withFinance(state, (f) => ({ ...f, gifts: f.gifts.filter((g) => g.id !== id) }))
}

/** Adds many gifts in one change (one cloud save). */
export function importGifts(state: AppState, inputs: GiftInput[]): AppState {
  const gifts: Gift[] = inputs.map((input) => ({ id: createId(), ...cleanGift(input) }))
  return withFinance(state, (f) => ({ ...f, gifts: [...gifts, ...f.gifts] }))
}

/** Creates any new sources, then adds many income entries in one change. */
export function importIncome(
  state: AppState,
  newSources: IncomeSource[],
  inputs: IncomeEntryInput[],
): AppState {
  const sources = newSources.map((s) => {
    const name = s.name.trim()
    if (!name) throw new Error('Source name is required')
    return { id: s.id, name }
  })
  const entries: IncomeEntry[] = inputs.map((input) => ({ id: createId(), ...cleanIncome(input) }))
  return withFinance(state, (f) => ({
    ...f,
    sources: [...f.sources, ...sources],
    entries: [...entries, ...f.entries],
  }))
}

export function updateFinanceSettings(state: AppState, settings: Partial<FinanceSettings>): AppState {
  if (settings.titheRate !== undefined) {
    if (!Number.isFinite(settings.titheRate) || settings.titheRate < 0 || settings.titheRate > 100) {
      throw new Error('Tithe rate must be between 0 and 100')
    }
  }
  return withFinance(state, (f) => ({ ...f, settings: { ...f.settings, ...settings } }))
}
