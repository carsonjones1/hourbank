import { useEffect, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import type { SyncStatus } from '../lib/cloudSync'

type AccountPanelProps = {
  open: boolean
  user: User | null
  status: SyncStatus
  onClose: () => void
  onSignIn: (email: string, password: string) => Promise<void>
  onSignUp: (email: string, password: string) => Promise<boolean>
  onSignOut: () => Promise<void>
  onSyncNow: () => void
}

const STATUS_TEXT: Record<SyncStatus, string> = {
  disabled: 'Cloud sync is not set up',
  'signed-out': 'Saved on this device only',
  syncing: 'Syncing…',
  synced: 'Synced to the cloud',
  offline: 'Offline — will sync when back online',
  error: 'Could not sync — will retry',
}

export function AccountPanel({
  open,
  user,
  status,
  onClose,
  onSignIn,
  onSignUp,
  onSignOut,
  onSyncNow,
}: AccountPanelProps) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    setNotice(null)
    setPassword('')
  }, [open])

  if (!open) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setNotice(null)
    if (!email.trim() || password.length < 6) {
      setError('Enter your email and a password of at least 6 characters.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'sign-in') {
        await onSignIn(email.trim(), password)
        onClose()
      } else {
        const needsConfirm = await onSignUp(email.trim(), password)
        if (needsConfirm) {
          setNotice('Check your email to confirm your account, then sign in here.')
          setMode('sign-in')
          setPassword('')
        } else {
          onClose()
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong'
      setError(
        /fetch|network/i.test(message)
          ? "Can't reach the sync server. Check your connection and try again."
          : message,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-sheet"
        role="dialog"
        aria-labelledby="account-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="account-title">{user ? 'Account' : mode === 'sign-in' ? 'Sign in' : 'Create account'}</h2>
            <p className="settings-job-label">
              <span className={`sync-dot is-${status}`} aria-hidden="true" /> {STATUS_TEXT[status]}
            </p>
          </div>
        </div>

        {user ? (
          <>
            <p className="account-copy">
              Signed in as <strong>{user.email}</strong>. Sign in with the same account on any device
              to see the same hours and jobs.
            </p>
            <div className="settings-actions account-actions">
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await onSignOut()
                    onClose()
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Sign out
              </button>
              <button type="button" className="btn btn-ghost" onClick={onSyncNow}>
                Sync now
              </button>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <p className="account-copy">
              {mode === 'sign-in'
                ? 'Sign in to sync your hours and jobs across devices.'
                : 'Your hours on this device will be saved to your new account.'}
            </p>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            {error && <p className="form-error">{error}</p>}
            {notice && <p className="form-notice">{notice}</p>}
            <div className="settings-actions account-actions">
              <button
                type="button"
                className="btn btn-ghost account-switch"
                onClick={() => {
                  setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')
                  setError(null)
                  setNotice(null)
                }}
              >
                {mode === 'sign-in' ? 'Create account' : 'Have an account? Sign in'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? '…' : mode === 'sign-in' ? 'Sign in' : 'Create'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
