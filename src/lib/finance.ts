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
  /** Portion of payments that matched recorded income */
  covered: number
  /** Still to pay (never negative) */
  owed: number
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
 * Each tithing payment covers untithed income received on or before the
 * payment's date, oldest first. Whatever a payment can't apply is assumed to
 * be for income that was never recorded here, so it is not carried forward.
 */
export function computeTithing(rows: IncomeRow[], gifts: Gift[], ratePercent: number): TitheSummary {
  const rate = ratePercent / 100
  const payments = gifts
    .filter((g) => g.kind === 'tithing')
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const paid = sumAmounts(payments)

  type Open = { row: IncomeRow; due: number; covered: number }
  const titheable: Open[] = []
  const lines = new Map<string, TitheLine>()
  for (const row of [...rows].sort((a, b) => -byDateDesc(a, b))) {
    if (row.titheExempt || rate <= 0) {
      lines.set(row.id, { status: 'exempt', due: 0, covered: 0 })
    } else {
      titheable.push({ row, due: roundCents(row.amount * rate), covered: 0 })
    }
  }

  let applied = 0
  // Lines before `next` are fully covered; coverage only ever moves forward.
  let next = 0
  for (const payment of payments) {
    let remaining = payment.amount
    for (let i = next; i < titheable.length; i++) {
      const line = titheable[i]
      if (remaining <= CENT) break
      if (line.row.date > payment.date) break // income after this payment
      const open = roundCents(line.due - line.covered)
      if (open <= CENT) {
        if (i === next) next++
        continue
      }
      const take = roundCents(Math.min(open, remaining))
      line.covered = roundCents(line.covered + take)
      remaining = roundCents(remaining - take)
      applied += take
      if (i === next && line.covered >= line.due - CENT) next++
    }
  }

  let due = 0
  let untithedIncome = 0
  for (const line of titheable) {
    due += line.due
    const status: TitheStatus =
      line.covered >= line.due - CENT ? 'tithed' : line.covered > CENT ? 'partial' : 'owed'
    if (status !== 'tithed') untithedIncome += line.row.amount * (1 - line.covered / line.due)
    lines.set(line.row.id, { status, due: line.due, covered: line.covered })
  }

  due = roundCents(due)
  applied = roundCents(applied)
  return {
    due,
    paid,
    covered: applied,
    owed: roundCents(Math.max(0, due - applied)),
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
