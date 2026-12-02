#!/usr/bin/env node
// Add or list Hourbank income and giving directly in Supabase.
//
// Needs VITE_SUPABASE_URL in .env and SUPABASE_SECRET_KEY in .env.local (git-ignored).
// Writes are a dry run unless you pass --yes.
//
//   node scripts/finance.mjs list [--year 2026] [--what gifts|income]
//   node scripts/finance.mjs add-gift --date 2026-12-01 --amount 120 [--kind tithing|donation] [--to "Crossroads Church"] [--note "..."] [--tax] [--yes]
//   node scripts/finance.mjs add-income --date 2026-12-01 --amount 500 --source "Freelance" [--note "..."] [--exempt] [--yes]
//   node scripts/finance.mjs import-gifts file.csv [--kind tithing|donation] [--yes]
//   node scripts/finance.mjs import-income file.csv [--source "Name"] [--yes]
//
// Options: --user <uuid> picks the account when the table holds more than one.

import { readFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { guessColumn, looksLikeHeader, parseAmount, parseCsv, parseDate, parseFlag } from '../src/lib/csvImport.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TABLE = 'hourbanks'

// ---------- args & env ----------

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) flags[key] = true
      else {
        flags[key] = next
        i++
      }
    } else positional.push(a)
  }
  return { positional, flags }
}

function readEnvFile(name) {
  const path = join(ROOT, name)
  if (!existsSync(path)) return {}
  const env = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return env
}

function fail(message) {
  console.error(`Error: ${message}`)
  process.exit(1)
}

const env = { ...readEnvFile('.env'), ...readEnvFile('.env.local'), ...process.env }
const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
const secret = env.SUPABASE_SECRET_KEY
if (!url) fail('VITE_SUPABASE_URL is missing from .env')
if (!secret) fail('SUPABASE_SECRET_KEY is missing from .env.local')

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

// ---------- data helpers ----------

const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
const round = (n) => Math.round(n * 100) / 100

function normalizeFinance(f) {
  return {
    sources: Array.isArray(f?.sources) ? f.sources : [],
    entries: Array.isArray(f?.entries) ? f.entries : [],
    gifts: Array.isArray(f?.gifts) ? f.gifts : [],
    settings: {
      titheRate: typeof f?.settings?.titheRate === 'number' ? f.settings.titheRate : 10,
      includeHoursPayouts:
        typeof f?.settings?.includeHoursPayouts === 'boolean' ? f.settings.includeHoursPayouts : true,
    },
  }
}

async function loadRow(userId) {
  let query = supabase.from(TABLE).select('user_id, data, updated_at')
  if (userId) query = query.eq('user_id', userId)
  const { data, error } = await query
  if (error) fail(error.message)
  if (!data || data.length === 0) fail('No Hourbank data found. Sign in to the app once first.')
  if (data.length > 1) {
    fail(`Several accounts found; pass --user with one of:\n  ${data.map((r) => r.user_id).join('\n  ')}`)
  }
  return data[0]
}

/** Applies `change` to the row, retrying if the app saved in between. */
async function writeFinance(userId, change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await loadRow(userId)
    const finance = normalizeFinance(row.data?.finance)
    const nextData = { ...row.data, finance: change(finance) }
    const { data, error } = await supabase
      .from(TABLE)
      .update({ data: nextData, updated_at: new Date().toISOString() })
      .eq('user_id', row.user_id)
      .eq('updated_at', row.updated_at)
      .select('user_id')
    if (error) fail(error.message)
    if (data && data.length === 1) return
    // Someone saved in between; reload and try again.
  }
  fail('The data kept changing while saving. Close the app and try again.')
}

const dupKey = (date, amount, label) => `${date}|${Number(amount).toFixed(2)}|${(label ?? '').trim().toLowerCase()}`

function markDuplicates(candidates, existingKeys) {
  const counts = new Map()
  for (const k of existingKeys) counts.set(k, (counts.get(k) ?? 0) + 1)
  return candidates.map((c) => {
    const n = counts.get(c.key) ?? 0
    if (n > 0) {
      counts.set(c.key, n - 1)
      return { ...c, duplicate: true }
    }
    return { ...c, duplicate: false }
  })
}

function requireDate(raw) {
  const d = parseDate(String(raw ?? ''))
  if (!d) fail(`Can't read date "${raw ?? ''}" (use 2026-12-01 or 12/1/2026)`)
  return d
}

function requireAmount(raw) {
  const a = parseAmount(String(raw ?? ''))
  if (a === null || a <= 0) fail(`Amount must be a number above 0 (got "${raw ?? ''}")`)
  return a
}

function giftKind(raw, fallback = 'tithing') {
  if (raw === true || raw === undefined || raw === '') return fallback
  if (/tith/i.test(raw)) return 'tithing'
  if (/donat|charit|gift/i.test(raw)) return 'donation'
  fail(`Unknown kind "${raw}" (use tithing or donation)`)
}

// ---------- preview & confirm ----------

function printPlan(title, rows, describe) {
  const fresh = rows.filter((r) => !r.duplicate)
  const dups = rows.length - fresh.length
  console.log(`\n${title}: ${fresh.length} new, ${money(round(fresh.reduce((s, r) => s + r.amount, 0)))}` +
    (dups ? ` (${dups} already recorded, skipped)` : ''))
  for (const r of rows) console.log(`  ${r.duplicate ? 'skip' : ' add'}  ${describe(r)}`)
  return fresh
}

function finish(flags, fresh) {
  if (fresh.length === 0) {
    console.log('\nNothing new to write.')
    return false
  }
  if (!flags.yes) {
    console.log('\nDry run. Re-run with --yes to save.')
    return false
  }
  return true
}

// ---------- commands ----------

async function list(flags) {
  const row = await loadRow(flags.user)
  const f = normalizeFinance(row.data?.finance)
  const year = flags.year ? String(flags.year) : null
  const inYear = (d) => !year || d.startsWith(`${year}-`)
  const names = new Map(f.sources.map((s) => [s.id, s.name]))

  if (flags.what !== 'income') {
    const gifts = f.gifts.filter((g) => inYear(g.date)).sort((a, b) => a.date.localeCompare(b.date))
    console.log(`\nGiving${year ? ` in ${year}` : ''}: ${gifts.length} entries, ${money(round(gifts.reduce((s, g) => s + g.amount, 0)))}`)
    for (const g of gifts) {
      console.log(`  ${g.date}  ${money(g.amount).padStart(11)}  ${g.kind.padEnd(8)}  ${g.recipient ?? ''}${g.note ? ` — ${g.note}` : ''}`)
    }
  }
  if (flags.what !== 'gifts') {
    const entries = f.entries.filter((e) => inYear(e.date)).sort((a, b) => a.date.localeCompare(b.date))
    console.log(`\nIncome entered by hand${year ? ` in ${year}` : ''}: ${entries.length} entries, ${money(round(entries.reduce((s, e) => s + e.amount, 0)))}`)
    for (const e of entries) {
      console.log(`  ${e.date}  ${money(e.amount).padStart(11)}  ${names.get(e.sourceId) ?? '?'}${e.note ? ` — ${e.note}` : ''}${e.titheExempt ? ' (tithe-exempt)' : ''}`)
    }
    const payouts = (row.data?.jobs ?? []).flatMap((j) => (j.payouts ?? []).map((p) => ({ ...p, job: j.name })))
      .filter((p) => inYear(p.at.slice(0, 10)))
    if (payouts.length) {
      console.log(`\nHours cash-outs${year ? ` in ${year}` : ''}: ${payouts.length}, ${money(round(payouts.reduce((s, p) => s + p.amount, 0)))}` +
        (f.settings.includeHoursPayouts ? ' (counted as income)' : ' (not counted as income)'))
    }
  }
}

async function addGifts(flags, gifts) {
  const row = await loadRow(flags.user)
  const f = normalizeFinance(row.data?.finance)
  const planned = markDuplicates(
    gifts.map((g) => ({ ...g, key: dupKey(g.date, g.amount, g.recipient) })),
    f.gifts.map((g) => dupKey(g.date, g.amount, g.recipient)),
  )
  const fresh = printPlan('Giving', planned, (g) =>
    `${g.date}  ${money(g.amount).padStart(11)}  ${g.kind.padEnd(8)}  ${g.recipient ?? ''}${g.note ? ` — ${g.note}` : ''}${g.taxDeductible ? ' (tax-deductible)' : ''}`)
  if (!finish(flags, fresh)) return

  const toAdd = fresh.map(({ key, duplicate, ...g }) => ({ id: randomUUID(), ...g }))
  await writeFinance(row.user_id, (fin) => ({ ...fin, gifts: [...toAdd, ...fin.gifts] }))
  console.log(`\nSaved ${toAdd.length}. Open Hourbank tabs update on their own.`)
}

async function addIncome(flags, items) {
  const row = await loadRow(flags.user)
  const f = normalizeFinance(row.data?.finance)
  const names = new Map(f.sources.map((s) => [s.id, s.name]))
  const planned = markDuplicates(
    items.map((e) => ({ ...e, key: dupKey(e.date, e.amount, e.sourceName) })),
    f.entries.map((e) => dupKey(e.date, e.amount, names.get(e.sourceId))),
  )
  const known = new Set(f.sources.map((s) => s.name.trim().toLowerCase()))
  const fresh = printPlan('Income', planned, (e) =>
    `${e.date}  ${money(e.amount).padStart(11)}  ${e.sourceName}${known.has(e.sourceName.trim().toLowerCase()) ? '' : ' (new source)'}${e.note ? ` — ${e.note}` : ''}${e.titheExempt ? ' (tithe-exempt)' : ''}`)
  if (!finish(flags, fresh)) return

  await writeFinance(row.user_id, (fin) => {
    const byName = new Map(fin.sources.map((s) => [s.name.trim().toLowerCase(), s.id]))
    const sources = [...fin.sources]
    const entries = fresh.map((e) => {
      const key = e.sourceName.trim().toLowerCase()
      let sourceId = byName.get(key)
      if (!sourceId) {
        sourceId = randomUUID()
        byName.set(key, sourceId)
        sources.push({ id: sourceId, name: e.sourceName.trim() })
      }
      return {
        id: randomUUID(),
        sourceId,
        date: e.date,
        amount: e.amount,
        ...(e.note ? { note: e.note } : {}),
        ...(e.titheExempt ? { titheExempt: true } : {}),
      }
    })
    return { ...fin, sources, entries: [...entries, ...fin.entries] }
  })
  console.log(`\nSaved ${fresh.length}. Open Hourbank tabs update on their own.`)
}

function readCsvRows(file, fields) {
  if (!file) fail('Give a CSV file path')
  if (!existsSync(file)) fail(`File not found: ${file}`)
  const rows = parseCsv(readFileSync(file, 'utf8'))
  if (rows.length === 0) fail('The file has no rows')
  if (!looksLikeHeader(rows[0])) fail('The first row must be column names (Date, Amount, …)')
  const header = rows[0]
  const cols = Object.fromEntries(Object.entries(fields).map(([k, aliases]) => [k, guessColumn(header, aliases)]))
  if (cols.date < 0 || cols.amount < 0) fail(`Couldn't find Date and Amount columns in: ${header.join(', ')}`)
  const get = (r, k) => (cols[k] >= 0 ? (r[cols[k]] ?? '').trim() : '')
  return rows.slice(1).map((r, i) => ({ line: i + 2, get: (k) => get(r, k) }))
}

function rowValues(row) {
  const date = parseDate(row.get('date'))
  const amount = parseAmount(row.get('amount'))
  if (!date || amount === null || amount <= 0) {
    console.warn(`  Row ${row.line}: skipped, can't read date "${row.get('date')}" or amount "${row.get('amount')}"`)
    return null
  }
  return { date, amount }
}

const { positional, flags } = parseArgs(process.argv.slice(2))
const [command, file] = positional

switch (command) {
  case 'list':
    await list(flags)
    break
  case 'add-gift':
    await addGifts(flags, [{
      kind: giftKind(flags.kind),
      date: requireDate(flags.date),
      amount: requireAmount(flags.amount),
      ...(typeof flags.to === 'string' ? { recipient: flags.to } : {}),
      ...(typeof flags.note === 'string' ? { note: flags.note } : {}),
      ...(flags.tax ? { taxDeductible: true } : {}),
    }])
    break
  case 'add-income':
    if (typeof flags.source !== 'string') fail('--source is required')
    await addIncome(flags, [{
      date: requireDate(flags.date),
      amount: requireAmount(flags.amount),
      sourceName: flags.source,
      ...(typeof flags.note === 'string' ? { note: flags.note } : {}),
      ...(flags.exempt ? { titheExempt: true } : {}),
    }])
    break
  case 'import-gifts': {
    const fallback = giftKind(flags.kind)
    const gifts = readCsvRows(file, {
      date: ['date', 'day', 'paid on'],
      amount: ['amount', 'total', 'value', 'sum'],
      recipient: ['recipient', 'paid to', 'payee', 'organization', 'charity', 'church'],
      note: ['note', 'notes', 'reason', 'memo', 'description'],
      kind: ['type', 'kind', 'category'],
      tax: ['tax deductible', 'deductible'],
    }).flatMap((r) => {
      const v = rowValues(r)
      if (!v) return []
      const kindCell = r.get('kind')
      return [{
        kind: kindCell ? giftKind(kindCell, fallback) : fallback,
        ...v,
        ...(r.get('recipient') ? { recipient: r.get('recipient') } : {}),
        ...(r.get('note') ? { note: r.get('note') } : {}),
        ...(parseFlag(r.get('tax')) ? { taxDeductible: true } : {}),
      }]
    })
    await addGifts(flags, gifts)
    break
  }
  case 'import-income': {
    const items = readCsvRows(file, {
      date: ['date', 'day', 'received'],
      amount: ['amount', 'total', 'value', 'sum', 'net', 'gross'],
      source: ['source', 'from', 'payer', 'employer', 'client', 'job'],
      note: ['note', 'notes', 'memo', 'description'],
      exempt: ['tithe exempt', 'exempt'],
    }).flatMap((r) => {
      const v = rowValues(r)
      if (!v) return []
      const sourceName = r.get('source') || (typeof flags.source === 'string' ? flags.source : '')
      if (!sourceName) {
        console.warn(`  Row ${r.line}: skipped, no source (add a Source column or pass --source)`)
        return []
      }
      return [{
        ...v,
        sourceName,
        ...(r.get('note') ? { note: r.get('note') } : {}),
        ...(parseFlag(r.get('exempt')) ? { titheExempt: true } : {}),
      }]
    })
    await addIncome(flags, items)
    break
  }
  default:
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'))
}
