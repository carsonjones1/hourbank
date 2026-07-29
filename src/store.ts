import { createId, entryDurationHours } from './lib/time'
import type { AppState, Payout, Settings, TimeEntry } from './types'

const STORAGE_KEY = 'hourbank.v1'

const DEFAULT_SETTINGS: Settings = {
  hourlyRate: 20,
  payoutGoalHours: 15,
}

const DEFAULT_STATE: AppState = {
  entries: [],
  payouts: [],
  settings: DEFAULT_SETTINGS,
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return structuredClone(DEFAULT_STATE)
    const parsed = JSON.parse(raw) as Partial<AppState>
    return {
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      payouts: Array.isArray(parsed.payouts) ? parsed.payouts : [],
      settings: {
        hourlyRate: parsed.settings?.hourlyRate ?? DEFAULT_SETTINGS.hourlyRate,
        payoutGoalHours:
          parsed.settings?.payoutGoalHours ?? DEFAULT_SETTINGS.payoutGoalHours,
      },
    }
  } catch {
    return structuredClone(DEFAULT_STATE)
  }
}

export function saveState(state: AppState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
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
  if (getOpenEntry(state.entries)) return state
  const entry: TimeEntry = {
    id: createId(),
    start: new Date().toISOString(),
    end: null,
  }
  return { ...state, entries: [entry, ...state.entries] }
}

export function clockOut(state: AppState): AppState {
  const open = getOpenEntry(state.entries)
  if (!open) return state
  const end = new Date().toISOString()
  return {
    ...state,
    entries: state.entries.map((e) =>
      e.id === open.id ? { ...e, end } : e,
    ),
  }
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
  const entry: TimeEntry = {
    id: createId(),
    start,
    end,
    note: note?.trim() || undefined,
  }
  return {
    ...state,
    entries: [entry, ...state.entries],
  }
}

export function updateEntry(
  state: AppState,
  id: string,
  patch: { start: string; end: string | null; note?: string },
): AppState {
  if (patch.end && new Date(patch.end).getTime() <= new Date(patch.start).getTime()) {
    throw new Error('End time must be after start time')
  }
  return {
    ...state,
    entries: state.entries.map((e) =>
      e.id === id
        ? {
            ...e,
            start: patch.start,
            end: patch.end,
            note: patch.note?.trim() || undefined,
          }
        : e,
    ),
  }
}

export function deleteEntry(state: AppState, id: string): AppState {
  return {
    ...state,
    entries: state.entries.filter((e) => e.id !== id),
  }
}

export function updateSettings(
  state: AppState,
  settings: Partial<Settings>,
): AppState {
  return {
    ...state,
    settings: { ...state.settings, ...settings },
  }
}

export function cashOut(state: AppState): AppState {
  if (getOpenEntry(state.entries)) {
    throw new Error('Clock out before cashing out')
  }
  const unpaid = getUnpaidEntries(state.entries)
  if (unpaid.length === 0) {
    throw new Error('No unpaid hours to cash out')
  }
  const at = new Date().toISOString()
  const hours = Math.round(
    unpaid.reduce((sum, e) => sum + entryDurationHours(e), 0) * 100,
  ) / 100
  const rate = state.settings.hourlyRate
  const payout: Payout = {
    id: createId(),
    at,
    hours,
    rate,
    amount: Math.round(hours * rate * 100) / 100,
    entryIds: unpaid.map((e) => e.id),
  }
  return {
    ...state,
    payouts: [payout, ...state.payouts],
    entries: state.entries.map((e) =>
      unpaid.some((u) => u.id === e.id) ? { ...e, paidOutAt: at } : e,
    ),
  }
}
