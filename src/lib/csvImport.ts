/** Parses CSV text (RFC 4180 quoting, comma / semicolon / tab separated) into rows of cells. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = [',', '\t', ';'].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best,
  )

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => r.some((c) => c !== ''))
}

/** "$1,450.00", "1450", "(25.00)" → number; null when not a number. */
export function parseAmount(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const negative = /^\(.*\)$/.test(trimmed) || trimmed.startsWith('-')
  const digits = trimmed.replace(/[^0-9.]/g, '')
  if (!digits || !/^\d*\.?\d*$/.test(digits)) return null
  const value = Number(digits)
  if (!Number.isFinite(value)) return null
  return Math.round((negative ? -value : value) * 100) / 100
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function validDate(y: number, m: number, d: number): string | null {
  const date = new Date(y, m - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/**
 * Accepts 2025-07-10, 7/10/2025, 7/10/25, 7-10-2025, Excel serial numbers
 * (45848), and text like "Jul 10, 2025". Slash dates are read as month/day.
 */
export function parseDate(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return validDate(Number(m[1]), Number(m[2]), Number(m[3]))

  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/)
  if (m) {
    let year = Number(m[3])
    if (m[3].length === 2) year += year >= 70 ? 1900 : 2000
    return validDate(year, Number(m[1]), Number(m[2]))
  }

  if (/^\d{5}(\.\d+)?$/.test(s)) {
    // Excel serial date (days since 1899-12-30)
    const ms = Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000
    const d = new Date(ms)
    return validDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
  }

  if (/[a-z]/i.test(s)) {
    const d = new Date(s)
    if (!Number.isNaN(d.getTime())) return validDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
  }
  return null
}

/** Yes/true/x/1 → true */
export function parseFlag(raw: string): boolean {
  return /^(y|yes|true|x|1|✓|✔)$/i.test(raw.trim())
}

/** Index of the first header matching any alias (case/spacing-insensitive), or -1. */
export function guessColumn(headers: string[], aliases: string[]): number {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  const normalized = headers.map(norm)
  for (const alias of aliases) {
    const i = normalized.indexOf(norm(alias))
    if (i !== -1) return i
  }
  for (const alias of aliases) {
    const i = normalized.findIndex((h) => h.includes(norm(alias)))
    if (i !== -1) return i
  }
  return -1
}

/** True when the first row looks like headers rather than data. */
export function looksLikeHeader(row: string[]): boolean {
  return !row.some((cell) => parseDate(cell) !== null || parseAmount(cell) !== null)
}
