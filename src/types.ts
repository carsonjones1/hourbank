export type TimeEntry = {
  id: string
  start: string
  end: string | null
  note?: string
  paidOutAt?: string
}

export type Payout = {
  id: string
  at: string
  hours: number
  rate: number
  amount: number
  entryIds: string[]
}

export type Settings = {
  hourlyRate: number
  payoutGoalHours: number
}

export type Job = {
  id: string
  name: string
  entries: TimeEntry[]
  payouts: Payout[]
  settings: Settings
}

export type IncomeSource = {
  id: string
  name: string
}

export type IncomeEntry = {
  id: string
  sourceId: string
  /** Local calendar date, YYYY-MM-DD */
  date: string
  amount: number
  note?: string
  /** Not counted toward tithing (gifts you already tithed, reimbursements, etc.) */
  titheExempt?: boolean
}

export type GiftKind = 'tithing' | 'donation'

export type Gift = {
  id: string
  kind: GiftKind
  /** Local calendar date, YYYY-MM-DD */
  date: string
  amount: number
  recipient?: string
  note?: string
  taxDeductible?: boolean
}

export type FinanceSettings = {
  /** Percent, e.g. 10 */
  titheRate: number
  /** Count Hours cash-outs as income automatically */
  includeHoursPayouts: boolean
}

export type Finance = {
  sources: IncomeSource[]
  entries: IncomeEntry[]
  gifts: Gift[]
  settings: FinanceSettings
}

export type AppState = {
  jobs: Job[]
  activeJobId: string
  finance: Finance
}

export type AppView = 'hours' | 'income' | 'giving' | 'totals'

export type HistoryFilter = 'today' | 'week' | 'period'
