// Import past hours from a spreadsheet (#1805, first slice): a student picks a
// CSV or Excel file on Log Hours, says which column is which, and sees every
// row checked before anything is added. Pure, so tests/importPastHours.test.js
// can run it; the card is src/components/ImportPastHoursCard.jsx.
//
// Each row is checked the way the Log Hours form checks one entry: a readable
// date that isn't in the future or before the school's earliest date
// (earliestLogDate), hours between 0 and 24, an activity, and then the
// school's own rules through validateLogAgainstPolicy (passed in as
// `validate`, the one validator the server also runs). A row that looks like
// one already logged, or like an earlier row in the same file
// (findLikelyDuplicate), is skipped rather than added twice.
import { parseCsv } from './rosterCsv.js'
import { COLUMNS, toIsoDate } from './importHours.js'
import { findLikelyDuplicate } from './duplicateLog.js'
import { earliestLogDate } from './pastHours.js'

/** The columns a file can fill, in the order the card asks for them. */
export const IMPORT_FIELDS = ['date', 'activity', 'hours', 'orgName', 'category', 'notes']
export const REQUIRED_FIELDS = ['date', 'activity', 'hours']
/** More rows than this in one file are left out (and counted). */
export const MAX_IMPORT_ROWS = 500

const norm = (h) => String(h || '').toLowerCase().replace(/[^a-z]/g, '')
const blankRow = (r) => r.every((c) => !String(c ?? '').trim())

/** CSV text → { header, body } with blank rows dropped. */
export function readTable(text) {
  const table = parseCsv(String(text || '').replace(/^\uFEFF/, '')).filter((r) => !blankRow(r))
  if (!table.length) return { header: [], body: [] }
  return { header: table[0].map((h) => String(h ?? '').trim()), body: table.slice(1) }
}

/** Column index for each field, found by its header (-1 = not in the file). */
export function guessMapping(header) {
  const names = (header || []).map(norm)
  const used = new Set()
  const out = {}
  for (const field of IMPORT_FIELDS) {
    const idx = names.findIndex((n, i) => !used.has(i) && n && COLUMNS[field](n))
    out[field] = idx
    if (idx >= 0) used.add(idx)
  }
  return out
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad = (n) => String(n).padStart(2, '0')

function realDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/**
 * "2026-09-14", "9/14/2026", "9/14/26", "Sep 14, 2026", "14 September 2026"
 * → "2026-09-14"; '' when unreadable or not a real day.
 */
export function parseImportDate(value) {
  const v = String(value ?? '').trim()
  if (!v) return ''
  let y, m, d
  const iso = toIsoDate(v)
  if (iso) {
    [y, m, d] = iso.split('-').map(Number)
  } else {
    const words = v.toLowerCase().replace(/[,.]/g, ' ').split(/\s+/).filter(Boolean)
    const monthAt = words.findIndex((w) => MONTHS.includes(w.slice(0, 3)) && /^[a-z]+$/.test(w))
    const nums = words.filter((w) => /^\d+(st|nd|rd|th)?$/.test(w)).map((w) => parseInt(w, 10))
    if (monthAt < 0 || nums.length !== 2) return ''
    m = MONTHS.indexOf(words[monthAt].slice(0, 3)) + 1
    const year = nums.find((n) => n > 31)
    if (!year) return ''
    y = year
    d = nums.find((n) => n !== year)
  }
  if (!y || !m || !d || !realDate(y, m, d)) return ''
  return `${y}-${pad(m)}-${pad(d)}`
}

/** "2.5", "2.5 hrs", "1:30" (h:mm) → hours as a number; NaN when unreadable. */
export function parseImportHours(value) {
  const v = String(value ?? '').trim().toLowerCase()
  if (!v) return NaN
  const hm = /^(\d{1,2}):([0-5]\d)$/.exec(v)
  if (hm) return Number(hm[1]) + Number(hm[2]) / 60
  const m = /^(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hour|hours)?$/.exec(v)
  if (!m) return NaN
  return Number(m[1].replace(',', '.'))
}

const localYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The school's category for what the file says, or the default. */
function pickCategory(raw, policy, categories) {
  const allowed = policy?.logRules?.allowedCategories || []
  const list = allowed.length ? allowed : (categories || [])
  const want = String(raw || '').trim().toLowerCase()
  const hit = want && list.find((c) => c.toLowerCase() === want)
  if (hit) return hit
  return allowed.length ? '' : (list[0] || '')
}

/**
 * Check every row of the file.
 * → [{ row, entry, status: 'ok' | 'duplicate' | 'error', problems: [{ code, message?, date? }] }]
 * `row` is the spreadsheet's own row number (the header is row 1). Problem
 * codes the card words itself: date, future, tooEarly, activity, hours,
 * duplicate, duplicateInFile; code 'rule' carries the validator's message.
 */
export function checkImportRows(body, mapping, { logs = [], policy = null, validate = null, categories = [], today = new Date() } = {}) {
  const todayYmd = localYmd(today)
  const earliest = earliestLogDate(policy?.logRules, today)
  const accepted = []
  const out = []
  const cell = (r, field) => (mapping[field] >= 0 ? String(r[mapping[field]] ?? '').trim() : '')
  ;(body || []).slice(0, MAX_IMPORT_ROWS).forEach((r, i) => {
    if (blankRow(r)) return
    const rawNotes = cell(r, 'notes')
    const entry = {
      date: parseImportDate(cell(r, 'date')),
      activity: cell(r, 'activity').slice(0, 200),
      hours: Math.round(parseImportHours(cell(r, 'hours')) * 100) / 100,
      orgName: cell(r, 'orgName').slice(0, 200),
      category: pickCategory(cell(r, 'category'), policy, categories),
      notes: rawNotes.slice(0, 2000),
    }
    const problems = []
    if (!entry.date) problems.push({ code: 'date' })
    else if (entry.date > todayYmd) problems.push({ code: 'future' })
    else if (earliest && entry.date < earliest) problems.push({ code: 'tooEarly', date: earliest })
    if (!entry.activity) problems.push({ code: 'activity' })
    if (!(entry.hours > 0 && entry.hours <= 24)) problems.push({ code: 'hours' })

    if (!problems.length && validate) {
      const sameDayHours = [...logs, ...accepted]
        .filter((l) => l.date === entry.date)
        .reduce((sum, l) => sum + (Number(l.hours) || 0), 0)
      const seen = new Set()
      for (const v of validate(policy, { ...entry, hasProof: false, hasStudentSignature: false, sameDayHours }) || []) {
        if (seen.has(v.message)) continue
        seen.add(v.message)
        problems.push({ code: 'rule', message: v.message })
      }
    }
    let status = problems.length ? 'error' : 'ok'
    if (status === 'ok') {
      if (findLikelyDuplicate(logs, entry)) { status = 'duplicate'; problems.push({ code: 'duplicate' }) }
      else if (findLikelyDuplicate(accepted, entry)) { status = 'duplicate'; problems.push({ code: 'duplicateInFile' }) }
    }
    if (status === 'ok') accepted.push(entry)
    out.push({ row: i + 2, entry, status, problems })
  })
  return out
}

/** Counts for the summary line. */
export function importCounts(rows, totalBodyRows = rows.length) {
  const c = { ok: 0, duplicate: 0, error: 0, leftOut: Math.max(0, totalBodyRows - MAX_IMPORT_ROWS) }
  for (const r of rows) c[r.status] += 1
  return c
}

/** A small CSV to start from, with the headers guessMapping reads. */
export const SAMPLE_IMPORT_CSV = 'Date,Activity,Hours,Organization,Category,Notes\n2026-09-14,Food drive,2.5,City Food Bank,Community Service,Sorted cans\n'
