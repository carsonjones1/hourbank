import type { Finance, Gift, Job } from '../types'

/** One line of income, whether entered by hand or derived from an Hours cash-out. */
export type IncomeRow = {
  id: string
  sourceId: string
  sourceName: string
  date: string
  amount: number
  note?: string
  titheExempt: boolean
  /** Comes from an Hours cash-out; edit it on the Hours tab instead. */
  fromHours: boolean
}

export type TitheStatus = 'tithed' | 'partial' | 'owed' | 'exempt'

export type TitheLine = { status: TitheStatus; due: number; covered: number }

export type TitheSummary = {
  /** Tithe due on all titheable income ever recorded */
  due: number
  /** All tithing payments ever recorded */
  paid: number
  /** Still to pay (never negative) */
  owed: number
  /** Paid beyond what is due, carried forward to future income */
  ahead: number
  /** Income not yet covered by tithing payments */
  untithedIncome: number
  lines: Map<string, TitheLine>
}

const CENT = 0.005

export function roundCents(n: number): number {
  return Math.round(n * 100) / 100
}

export function hoursSourceId(jobId: string): string {
  return `hours:${jobId}`
}

export function isHoursSource(sourceId: string): boolean {
  return sourceId.startsWith('hours:')
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

export function todayLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function isoToLocalDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function localDateToDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function formatLocalDate(date: string): string {
  return localDateToDate(date).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function formatMonth(monthKey: string): string {
  return localDateToDate(`${monthKey}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

export function yearOf(date: string): number {
  return Number(date.slice(0, 4))
}

export function monthKey(date: string): string {
  return date.slice(0, 7)
}

function byDateDesc(a: { date: string; id: string }, b: { date: string; id: string }): number {
  return b.date.localeCompare(a.date) || b.id.localeCompare(a.id)
}

/** Every income line: manual entries plus (optionally) Hours cash-outs. Newest first. */
export function allIncomeRows(finance: Finance, jobs: Job[]): IncomeRow[] {
  const names = new Map(finance.sources.map((s) => [s.id, s.name]))
  const rows: IncomeRow[] = finance.entries.map((e) => ({
    id: e.id,
    sourceId: e.sourceId,
    sourceName: names.get(e.sourceId) ?? 'Unknown source',
    date: e.date,
    amount: e.amount,
    note: e.note,
    titheExempt: Boolean(e.titheExempt),
    fromHours: false,
  }))
  if (finance.settings.includeHoursPayouts) {
    for (const job of jobs) {
      for (const payout of job.payouts) {
        rows.push({
          id: payout.id,
          sourceId: hoursSourceId(job.id),
          sourceName: job.name,
          date: isoToLocalDate(payout.at),
          amount: payout.amount,
          note: `${payout.hours} hrs × $${payout.rate}/hr`,
          titheExempt: false,
          fromHours: true,
        })
      }
    }
  }
  return rows.sort(byDateDesc)
}

/**
 * Tithing payments cover income oldest-first, so each income line can show
 * whether it has been tithed. Overpayment carries forward to future income.
 */
export function computeTithing(rows: IncomeRow[], gifts: Gift[], ratePercent: number): TitheSummary {
  const rate = ratePercent / 100
  const paid = roundCents(
    gifts.filter((g) => g.kind === 'tithing').reduce((sum, g) => sum + g.amount, 0),
  )
  const oldestFirst = [...rows].sort((a, b) => -byDateDesc(a, b))
  const lines = new Map<string, TitheLine>()
  let remaining = paid
  let due = 0
  let untithedIncome = 0

  for (const row of oldestFirst) {
    if (row.titheExempt || rate <= 0) {
      lines.set(row.id, { status: 'exempt', due: 0, covered: 0 })
      continue
    }
    const lineDue = roundCents(row.amount * rate)
    due += lineDue
    const covered = roundCents(Math.min(lineDue, Math.max(0, remaining)))
    remaining = roundCents(remaining - covered)
    const status: TitheStatus =
      covered >= lineDue - CENT ? 'tithed' : covered > CENT ? 'partial' : 'owed'
    if (status !== 'tithed') untithedIncome += row.amount * (1 - covered / lineDue)
    lines.set(row.id, { status, due: lineDue, covered })
  }

  due = roundCents(due)
  return {
    due,
    paid,
    owed: roundCents(Math.max(0, due - paid)),
    ahead: roundCents(Math.max(0, paid - due)),
    untithedIncome: roundCents(untithedIncome),
    lines,
  }
}

export function sumAmounts(items: { amount: number }[]): number {
  return roundCents(items.reduce((sum, item) => sum + item.amount, 0))
}

export function yearsWithData(dates: string[], current = new Date().getFullYear()): number[] {
  const years = new Set<number>([current])
  for (const d of dates) years.add(yearOf(d))
  return [...years].sort((a, b) => b - a)
}

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export function incomeToCsv(rows: IncomeRow[], tithe: TitheSummary): string {
  const header = ['date', 'source', 'amount', 'note', 'tithe_status', 'tithe_due', 'tithe_covered']
  const lines = rows.map((r) => {
    const t = tithe.lines.get(r.id)
    return [
      r.date,
      csvEscape(r.sourceName),
      r.amount.toFixed(2),
      csvEscape(r.note ?? ''),
      t?.status ?? '',
      (t?.due ?? 0).toFixed(2),
      (t?.covered ?? 0).toFixed(2),
    ].join(',')
  })
  return [header.join(','), ...lines].join('\n')
}

export function giftsToCsv(gifts: Gift[]): string {
  const header = ['date', 'type', 'amount', 'recipient', 'tax_deductible', 'note']
  const lines = gifts.map((g) =>
    [
      g.date,
      g.kind,
      g.amount.toFixed(2),
      csvEscape(g.recipient ?? ''),
      g.taxDeductible ? 'yes' : 'no',
      csvEscape(g.note ?? ''),
    ].join(','),
  )
  return [header.join(','), ...lines].join('\n')
}
