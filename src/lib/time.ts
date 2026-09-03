import type { HistoryFilter, TimeEntry } from '../types'

const MS_PER_HOUR = 1000 * 60 * 60

export function createId(): string {
  return crypto.randomUUID()
}

export function entryDurationMs(entry: TimeEntry, now = Date.now()): number {
  const start = new Date(entry.start).getTime()
  const end = entry.end ? new Date(entry.end).getTime() : now
  return Math.max(0, end - start)
}

export function entryDurationHours(entry: TimeEntry, now = Date.now()): number {
  return entryDurationMs(entry, now) / MS_PER_HOUR
}

export function formatHours(hours: number, digits = 2): string {
  return hours.toFixed(digits)
}

export function formatMoney(amount: number): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
  }).format(amount)
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
}

export function formatClockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fromDatetimeLocalValue(value: string): string {
  return new Date(value).toISOString()
}

export function addHoursToLocalDatetime(start: string, hours: number): string {
  const startMs = new Date(start).getTime()
  if (Number.isNaN(startMs)) {
    throw new Error('Enter a valid start time')
  }
  if (!(hours > 0) || Number.isNaN(hours)) {
    throw new Error('Enter hours greater than 0')
  }
  return toDatetimeLocalValue(new Date(startMs + hours * MS_PER_HOUR).toISOString())
}

export function hoursBetweenLocalDatetimes(start: string, end: string): number | null {
  const startMs = new Date(start).getTime()
  const endMs = new Date(end).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return null
  return Math.round(((endMs - startMs) / MS_PER_HOUR) * 100) / 100
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function startOfWeek(date: Date): Date {
  const day = startOfLocalDay(date)
  const weekday = day.getDay()
  day.setDate(day.getDate() - weekday)
  return day
}

export function filterEntries(
  entries: TimeEntry[],
  filter: HistoryFilter,
  lastPayoutAt: string | null,
): TimeEntry[] {
  const now = new Date()

  return entries
    .filter((entry) => {
      const start = new Date(entry.start)
      if (filter === 'today') {
        return start >= startOfLocalDay(now)
      }
      if (filter === 'week') {
        return start >= startOfWeek(now)
      }
      // Include unpaid work plus anything since the last cash-out.
      // Also keep the entries from the most recent payout visible so the period
      // doesn't go blank the moment you cash out.
      if (!lastPayoutAt) return true
      const last = new Date(lastPayoutAt).getTime()
      if (!entry.paidOutAt) return true
      if (entry.paidOutAt === lastPayoutAt) return true
      return start.getTime() >= last
    })
    .sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime())
}

export function entriesToCsv(entries: TimeEntry[]): string {
  const header = ['date', 'start', 'end', 'hours', 'note', 'paid']
  const rows = entries.map((entry) => {
    const hours = entry.end ? formatHours(entryDurationHours(entry)) : ''
    const paid = entry.paidOutAt ? 'yes' : entry.end ? 'no' : 'open'
    return [
      formatShortDate(entry.start),
      new Date(entry.start).toISOString(),
      entry.end ? new Date(entry.end).toISOString() : '',
      hours,
      csvEscape(entry.note ?? ''),
      paid,
    ].join(',')
  })
  return [header.join(','), ...rows].join('\n')
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
