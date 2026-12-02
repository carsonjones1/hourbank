import { useMemo } from 'react'
import { roundCents, yearOf, type IncomeRow } from '../lib/finance'
import { formatMoney } from '../lib/time'
import type { Gift } from '../types'

type TotalsViewProps = {
  incomeRows: IncomeRow[]
  gifts: Gift[]
  /** Every income source, so ones with no entries still show */
  sourceNames: string[]
  onOpenYear: (year: number) => void
}

type YearTotals = {
  year: number
  income: number
  tithing: number
  donations: number
  deductible: number
}

type Breakdown = { name: string; amount: number; count: number; first: string; last: string }

function breakdown<T>(items: T[], key: (item: T) => string, amount: (item: T) => number, date: (item: T) => string) {
  const map = new Map<string, Breakdown>()
  for (const item of items) {
    const name = key(item)
    const d = date(item)
    const row = map.get(name) ?? { name, amount: 0, count: 0, first: d, last: d }
    row.amount += amount(item)
    row.count += 1
    if (d < row.first) row.first = d
    if (d > row.last) row.last = d
    map.set(name, row)
  }
  return [...map.values()]
    .map((r) => ({ ...r, amount: roundCents(r.amount) }))
    .sort((a, b) => b.amount - a.amount)
}

function span(first: string, last: string): string {
  const a = yearOf(first)
  const b = yearOf(last)
  return a === b ? String(a) : `${a}–${b}`
}

export function TotalsView({ incomeRows, gifts, sourceNames, onOpenYear }: TotalsViewProps) {
  const years = useMemo<YearTotals[]>(() => {
    const map = new Map<number, YearTotals>()
    const get = (year: number) => {
      let row = map.get(year)
      if (!row) {
        row = { year, income: 0, tithing: 0, donations: 0, deductible: 0 }
        map.set(year, row)
      }
      return row
    }
    for (const r of incomeRows) get(yearOf(r.date)).income += r.amount
    for (const g of gifts) {
      const row = get(yearOf(g.date))
      if (g.kind === 'tithing') row.tithing += g.amount
      else row.donations += g.amount
      if (g.taxDeductible) row.deductible += g.amount
    }
    return [...map.values()]
      .map((r) => ({
        year: r.year,
        income: roundCents(r.income),
        tithing: roundCents(r.tithing),
        donations: roundCents(r.donations),
        deductible: roundCents(r.deductible),
      }))
      .sort((a, b) => b.year - a.year)
  }, [incomeRows, gifts])

  const all = years.reduce(
    (t, y) => ({
      income: t.income + y.income,
      tithing: t.tithing + y.tithing,
      donations: t.donations + y.donations,
      deductible: t.deductible + y.deductible,
    }),
    { income: 0, tithing: 0, donations: 0, deductible: 0 },
  )
  const totalGiven = roundCents(all.tithing + all.donations)

  const bySource = useMemo(() => {
    const rows = breakdown(incomeRows, (r) => r.sourceName, (r) => r.amount, (r) => r.date)
    const seen = new Set(rows.map((r) => r.name))
    const empty = sourceNames
      .filter((name) => !seen.has(name))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ name, amount: 0, count: 0, first: '', last: '' }))
    return [...rows, ...empty]
  }, [incomeRows, sourceNames])
  const byRecipient = useMemo(
    () =>
      breakdown(
        gifts,
        (g) => g.recipient?.trim() || (g.kind === 'tithing' ? 'Tithing (no recipient)' : 'Donation (no recipient)'),
        (g) => g.amount,
        (g) => g.date,
      ),
    [gifts],
  )

  if (years.length === 0) {
    return <p className="entry-empty">Add income or giving and your all-time totals will show up here.</p>
  }

  return (
    <>
      <section className="stat-grid" aria-label="All-time totals">
        <div className="stat-tile">
          <span className="bank-label">Income</span>
          <span className="stat-value">{formatMoney(roundCents(all.income))}</span>
        </div>
        <div className="stat-tile">
          <span className="bank-label">Tithing</span>
          <span className="stat-value">{formatMoney(roundCents(all.tithing))}</span>
        </div>
        <div className="stat-tile">
          <span className="bank-label">Donations</span>
          <span className="stat-value">{formatMoney(roundCents(all.donations))}</span>
        </div>
        <div className="stat-tile">
          <span className="bank-label">Total given</span>
          <span className="stat-value">{formatMoney(totalGiven)}</span>
        </div>
      </section>

      <section className="section-block" aria-label="Totals by year">
        <div className="section-head">
          <h2 className="section-title">By year</h2>
          <span className="section-total">Tap a year to open it</span>
        </div>
        <div className="totals-table-wrap">
          <table className="totals-table">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Income</th>
                <th scope="col">Tithing</th>
                <th scope="col">Donations</th>
                <th scope="col">Tax-deductible</th>
              </tr>
            </thead>
            <tbody>
              {years.map((y) => (
                <tr key={y.year}>
                  <th scope="row">
                    <button type="button" className="totals-year" onClick={() => onOpenYear(y.year)}>
                      {y.year}
                    </button>
                  </th>
                  <td>{formatMoney(y.income)}</td>
                  <td>{formatMoney(y.tithing)}</td>
                  <td>{formatMoney(y.donations)}</td>
                  <td>{formatMoney(y.deductible)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">All time</th>
                <td>{formatMoney(roundCents(all.income))}</td>
                <td>{formatMoney(roundCents(all.tithing))}</td>
                <td>{formatMoney(roundCents(all.donations))}</td>
                <td>{formatMoney(roundCents(all.deductible))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {bySource.length > 0 && (
        <BreakdownList title="Income by source" rows={bySource} total={roundCents(all.income)} />
      )}
      {byRecipient.length > 0 && (
        <BreakdownList title="Giving by recipient" rows={byRecipient} total={totalGiven} />
      )}
    </>
  )
}

function BreakdownList({ title, rows, total }: { title: string; rows: Breakdown[]; total: number }) {
  return (
    <section className="section-block" aria-label={title}>
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        <span className="section-total">{formatMoney(total)}</span>
      </div>
      <ul className="breakdown-list">
        {rows.map((r) => {
          const share = total > 0 ? (r.amount / total) * 100 : 0
          return (
            <li key={r.name} className="breakdown-row">
              <div className="breakdown-meta">
                <span className="breakdown-name">{r.name}</span>
                <span className="breakdown-amount">{formatMoney(r.amount)}</span>
              </div>
              <div className="breakdown-track" aria-hidden="true">
                <div className="breakdown-fill" style={{ width: `${r.amount > 0 ? Math.max(share, 0.5) : 0}%` }} />
              </div>
              <span className="breakdown-sub">
                {r.count === 0
                  ? 'No entries yet'
                  : `${r.count} ${r.count === 1 ? 'entry' : 'entries'} · ${span(r.first, r.last)} · ${Math.round(share)}%`}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
