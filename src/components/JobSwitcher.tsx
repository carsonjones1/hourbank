import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatMoney } from '../lib/time'
import { getOpenEntry } from '../store'
import type { Job } from '../types'

type JobSwitcherProps = {
  jobs: Job[]
  activeJobId: string
  defaultNewName: string
  closed?: boolean
  onSwitch: (jobId: string) => void
  onAdd: (name: string) => void
  onRename: (jobId: string, name: string) => void
  onDelete: (jobId: string) => void
}

type MenuMode = 'list' | 'add' | { rename: string }

export function JobSwitcher({
  jobs,
  activeJobId,
  defaultNewName,
  closed = false,
  onSwitch,
  onAdd,
  onRename,
  onDelete,
}: JobSwitcherProps) {
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<MenuMode>('list')
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [coords, setCoords] = useState({ top: 0, left: 0 })

  const activeJob = jobs.find((job) => job.id === activeJobId) ?? jobs[0]

  useEffect(() => {
    if (closed) setOpen(false)
  }, [closed])

  useEffect(() => {
    if (!open) {
      setMode('list')
      setDraft('')
      setError(null)
      return
    }

    const place = () => {
      const trigger = rootRef.current?.getBoundingClientRect()
      if (!trigger) return
      setCoords({ top: trigger.bottom + 6, left: trigger.left })
    }
    place()

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (!open || mode === 'list') return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [open, mode])

  const startAdd = () => {
    setError(null)
    setDraft(defaultNewName)
    setMode('add')
  }

  const startRename = (job: Job) => {
    setError(null)
    setDraft(job.name)
    setMode({ rename: job.id })
  }

  const submitName = () => {
    try {
      if (mode === 'add') {
        onAdd(draft)
        setOpen(false)
        return
      }
      if (mode !== 'list') {
        onRename(mode.rename, draft)
        setMode('list')
        setDraft('')
        setError(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save job')
    }
  }

  const removeJob = (job: Job) => {
    if (jobs.length <= 1) return
    const confirmed = window.confirm(
      `Delete “${job.name}” and all of its time entries? This cannot be undone.`,
    )
    if (!confirmed) return
    try {
      onDelete(job.id)
      setMode('list')
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete job')
    }
  }

  const menu = open
    ? createPortal(
        <div
          ref={menuRef}
          id={menuId}
          className="job-menu"
          role="listbox"
          aria-label="Jobs"
          style={{ top: coords.top, left: coords.left }}
        >
          {jobs.map((job) => {
            const selected = job.id === activeJobId
            const live = Boolean(getOpenEntry(job.entries))
            const renaming = mode !== 'list' && mode !== 'add' && mode.rename === job.id

            if (renaming) {
              return (
                <form
                  key={job.id}
                  className="job-menu-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    submitName()
                  }}
                >
                  <input
                    ref={inputRef}
                    className="job-menu-input"
                    value={draft}
                    maxLength={40}
                    aria-label="Job name"
                    onChange={(event) => {
                      setError(null)
                      setDraft(event.target.value)
                    }}
                  />
                  <button type="submit" className="btn btn-primary job-menu-mini">
                    Save
                  </button>
                </form>
              )
            }

            return (
              <div key={job.id} className={`job-menu-row ${selected ? 'is-selected' : ''}`}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className="job-menu-item"
                  onClick={() => {
                    onSwitch(job.id)
                    setOpen(false)
                  }}
                >
                  {live && <span className="job-live-dot" title="Clocked in" />}
                  <span className="job-menu-item-name">{job.name}</span>
                  <span className="job-menu-item-meta">
                    {formatMoney(job.settings.hourlyRate)}/hr
                  </span>
                </button>
                <button
                  type="button"
                  className="job-menu-icon"
                  aria-label={`Rename ${job.name}`}
                  onClick={() => startRename(job)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M11.4 2.6a1.4 1.4 0 0 1 2 2L6.2 11.8 3 12.7l.9-3.2 7.5-6.9Z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                {jobs.length > 1 && (
                  <button
                    type="button"
                    className="job-menu-icon is-danger"
                    aria-label={`Delete ${job.name}`}
                    onClick={() => removeJob(job)}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5v8.2c0 .7.5 1.3 1.2 1.3h3.6c.7 0 1.2-.6 1.2-1.3V4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                )}
              </div>
            )
          })}

          {mode === 'add' ? (
            <form
              className="job-menu-form"
              onSubmit={(event) => {
                event.preventDefault()
                submitName()
              }}
            >
              <input
                ref={inputRef}
                className="job-menu-input"
                value={draft}
                maxLength={40}
                placeholder="Job name"
                aria-label="New job name"
                onChange={(event) => {
                  setError(null)
                  setDraft(event.target.value)
                }}
              />
              <button type="submit" className="btn btn-primary job-menu-mini">
                Add
              </button>
            </form>
          ) : (
            <button type="button" className="job-menu-add" onClick={startAdd}>
              + Add job
            </button>
          )}

          {error && <p className="form-error job-menu-error">{error}</p>}
        </div>,
        document.body,
      )
    : null

  return (
    <div className="job-switcher" ref={rootRef}>
      <button
        type="button"
        className="btn btn-ghost job-switcher-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Current job: ${activeJob.name}. Change job`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="job-switcher-name">{activeJob.name}</span>
        <svg className="job-switcher-chevron" viewBox="0 0 12 8" aria-hidden="true">
          <path
            d="M1 1.5 6 6.5 11 1.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {menu}
    </div>
  )
}
