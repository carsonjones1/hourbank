import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { hydrateState } from '../store'
import type { AppState, Finance, Job } from '../types'

const META_KEY = 'hourbank.sync'
/** Must match the key the app state is saved under in store.ts */
const STATE_KEY = 'hourbank.v1'
const TABLE = 'hourbanks'
const PUSH_DELAY_MS = 800

export type SyncStatus = 'disabled' | 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error'

/** Per-device bookkeeping for which cloud version this device last saw. */
type SyncMeta = {
  userId: string
  /** updated_at of the last cloud version this device pulled or pushed */
  remoteUpdatedAt: string | null
  /** true when this device has edits not yet saved to the cloud */
  dirty: boolean
  localUpdatedAt: string | null
}

type RemoteRow = { data: unknown; updated_at: string }

/**
 * Postgres returns timestamps as "...+00:00" while the app writes "...Z",
 * so compare instants, not strings.
 */
function sameTime(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return a === b
  return new Date(a).getTime() === new Date(b).getTime()
}

function readMeta(): SyncMeta | null {
  try {
    const raw = localStorage.getItem(META_KEY)
    return raw ? (JSON.parse(raw) as SyncMeta) : null
  } catch {
    return null
  }
}

function writeMeta(meta: SyncMeta | null): void {
  try {
    if (meta) localStorage.setItem(META_KEY, JSON.stringify(meta))
    else localStorage.removeItem(META_KEY)
  } catch {
    // storage unavailable; sync still works for this session
  }
}

function isEmptyJob(job: Job): boolean {
  return job.entries.length === 0 && job.payouts.length === 0
}

function isUntouchedDefault(job: Job): boolean {
  return isEmptyJob(job) && /^Job \d+$/.test(job.name)
}

/**
 * First time this device links to an account: keep everything from both sides.
 * Jobs have unique ids, so the cloud's jobs plus this device's other jobs is lossless.
 */
function mergeOnFirstLink(remote: AppState, local: AppState): AppState {
  const remoteIds = new Set(remote.jobs.map((job) => job.id))
  const extras = local.jobs.filter((job) => !remoteIds.has(job.id) && !isEmptyJob(job))
  let jobs = [...remote.jobs, ...extras]
  if (jobs.some((job) => !isUntouchedDefault(job))) {
    jobs = jobs.filter((job) => !isUntouchedDefault(job))
  }
  const activeJobId = jobs.some((job) => job.id === remote.activeJobId)
    ? remote.activeJobId
    : jobs[0].id
  return { ...remote, jobs, activeJobId, finance: mergeFinance(remote.finance, local.finance) }
}

function unionById<T extends { id: string }>(primary: T[], extra: T[]): T[] {
  const ids = new Set(primary.map((item) => item.id))
  return [...primary, ...extra.filter((item) => !ids.has(item.id))]
}

function mergeFinance(remote: Finance, local: Finance): Finance {
  const localHasData = local.sources.length + local.entries.length + local.gifts.length > 0
  const remoteHasData = remote.sources.length + remote.entries.length + remote.gifts.length > 0
  return {
    sources: unionById(remote.sources, local.sources),
    entries: unionById(remote.entries, local.entries),
    gifts: unionById(remote.gifts, local.gifts),
    settings: !remoteHasData && localHasData ? local.settings : remote.settings,
  }
}

export function useCloudSync(state: AppState, setState: Dispatch<SetStateAction<AppState>>) {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(!supabase)
  const [status, setStatus] = useState<SyncStatus>(supabase ? 'signed-out' : 'disabled')

  const stateRef = useRef(state)
  stateRef.current = state
  const userRef = useRef<User | null>(null)
  userRef.current = user
  /** The state object we last set from the cloud, so it isn't treated as a local edit. */
  const appliedRemote = useRef<AppState | null>(null)
  const seenState = useRef<AppState>(state)
  const editCount = useRef(0)
  const pushTimer = useRef<number | null>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())

  const applyRemote = useCallback(
    (next: AppState) => {
      appliedRemote.current = next
      setState(next)
    },
    [setState],
  )

  const push = useCallback(async (userId: string) => {
    if (!supabase) return
    const editsAtStart = editCount.current
    const updatedAt = new Date().toISOString()
    const { error } = await supabase
      .from(TABLE)
      .upsert({ user_id: userId, data: stateRef.current, updated_at: updatedAt })
    if (error) throw error
    const meta = readMeta()
    writeMeta({
      userId,
      remoteUpdatedAt: updatedAt,
      dirty: editCount.current !== editsAtStart,
      localUpdatedAt: meta?.userId === userId ? meta.localUpdatedAt : null,
    })
  }, [])

  const sync = useCallback(async () => {
    const current = userRef.current
    if (!supabase || !current) return
    const userId = current.id
    setStatus('syncing')
    try {
      const localAtFetch = stateRef.current
      const { data, error } = await supabase
        .from(TABLE)
        .select('data, updated_at')
        .eq('user_id', userId)
        .maybeSingle<RemoteRow>()
      if (error) throw error
      if (userRef.current?.id !== userId) return

      const meta = readMeta()
      const local = stateRef.current
      // An edit landed while the fetch was in flight. Its dirty flag may not be
      // recorded yet, so never let the cloud copy overwrite it.
      const editedDuringFetch = local !== localAtFetch

      if (!meta || meta.userId !== userId) {
        // First sync on this device for this account.
        if (data) {
          const merged = mergeOnFirstLink(hydrateState(data.data), local)
          applyRemote(merged)
          stateRef.current = merged
        }
        writeMeta({ userId, remoteUpdatedAt: data?.updated_at ?? null, dirty: true, localUpdatedAt: null })
        await push(userId)
      } else if (!data) {
        await push(userId)
      } else if (sameTime(data.updated_at, meta.remoteUpdatedAt)) {
        if (meta.dirty || editedDuringFetch) await push(userId)
      } else if (
        editedDuringFetch ||
        (meta.dirty &&
          meta.localUpdatedAt &&
          new Date(meta.localUpdatedAt).getTime() > new Date(data.updated_at).getTime())
      ) {
        // Both changed; this device's edit is newer, so it wins.
        await push(userId)
      } else {
        const next = hydrateState(data.data)
        applyRemote(next)
        stateRef.current = next
        writeMeta({ userId, remoteUpdatedAt: data.updated_at, dirty: false, localUpdatedAt: null })
      }
      setStatus('synced')
    } catch {
      setStatus(navigator.onLine ? 'error' : 'offline')
    }
  }, [applyRemote, push])

  /** Serialize sync runs so pulls and pushes never overlap. */
  const runSync = useCallback(() => {
    queue.current = queue.current.then(sync, sync)
    return queue.current
  }, [sync])

  // Another tab of this app saved: adopt its state so this tab never syncs a stale copy.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || event.key !== STATE_KEY || !event.newValue) return
      try {
        const next = hydrateState(JSON.parse(event.newValue))
        stateRef.current = next
        applyRemote(next)
      } catch {
        // ignore malformed data from other tabs
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [applyRemote])

  // Track the signed-in user.
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setAuthReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null
      setUser((prev) => (prev?.id === next?.id ? prev : next))
    })
    return () => data.subscription.unsubscribe()
  }, [])

  // Record local edits and schedule a push.
  useEffect(() => {
    if (state === seenState.current) return
    seenState.current = state
    if (state === appliedRemote.current) return
    const current = userRef.current
    if (!current) return
    editCount.current += 1
    const meta = readMeta()
    if (meta?.userId === current.id) {
      writeMeta({ ...meta, dirty: true, localUpdatedAt: new Date().toISOString() })
    }
    if (pushTimer.current) window.clearTimeout(pushTimer.current)
    pushTimer.current = window.setTimeout(() => {
      pushTimer.current = null
      void runSync()
    }, PUSH_DELAY_MS)
  }, [state, runSync])

  // Sync on sign-in, on refocus, when back online, and when another device saves.
  useEffect(() => {
    if (!supabase || !user) {
      if (supabase && authReady) setStatus('signed-out')
      return
    }
    void runSync()

    const onWake = () => {
      if (document.visibilityState === 'visible') void runSync()
    }
    window.addEventListener('focus', onWake)
    window.addEventListener('online', onWake)
    document.addEventListener('visibilitychange', onWake)
    const interval = window.setInterval(onWake, 60_000)

    const channel = supabase
      .channel(`hourbank-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${user.id}` },
        (payload) => {
          const updatedAt = (payload.new as { updated_at?: string } | null)?.updated_at
          if (updatedAt && !sameTime(updatedAt, readMeta()?.remoteUpdatedAt)) void runSync()
        },
      )
      .subscribe()

    return () => {
      window.removeEventListener('focus', onWake)
      window.removeEventListener('online', onWake)
      document.removeEventListener('visibilitychange', onWake)
      window.clearInterval(interval)
      void supabase?.removeChannel(channel)
    }
  }, [user, authReady, runSync])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Cloud sync is not set up')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }, [])

  /** Returns true when the account still needs its email confirmed. */
  const signUp = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Cloud sync is not set up')
    const redirect = window.location.protocol.startsWith('http')
      ? window.location.origin + window.location.pathname
      : undefined
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: redirect ? { emailRedirectTo: redirect } : undefined,
    })
    if (error) throw error
    return !data.session
  }, [])

  /** Signs out and clears this device's copy; the data stays in the cloud. */
  const signOut = useCallback(
    async (resetLocal: () => AppState) => {
      if (!supabase) return
      await queue.current
      await supabase.auth.signOut()
      writeMeta(null)
      applyRemote(resetLocal())
    },
    [applyRemote],
  )

  return { enabled: Boolean(supabase), authReady, user, status, signIn, signUp, signOut, syncNow: runSync }
}
