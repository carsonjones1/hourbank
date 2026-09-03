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

export type AppState = {
  jobs: Job[]
  activeJobId: string
}

export type HistoryFilter = 'today' | 'week' | 'period'
