// Pure rules for the optional "extras" from #1805 (#1838): quests, daily
// check-ins, shoutouts, the photo gallery and the public impact page. No
// database here, so tests/engagement.test.js covers it. Routes: server/routes/engagement.js.

import { ACTIVITY_CATEGORIES } from '../src/lib/categories.js'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function validDay(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s)
}

function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function cleanText(v, max) {
  // Collapse control characters (keep line breaks) and trim.
  return String(v ?? '').replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)
}

// ─── Quests ──────────────────────────────────────────────────────────────
export const QUEST_MAX_DAYS = 366
export const MAX_OPEN_QUESTS = 20

// A school's quest from a request body: { title, category ('' = any cause),
// targetHours, startsOn, endsOn }. Returns { quest } or { error }.
export function readQuest(body = {}) {
  const title = cleanText(body.title, 80)
  if (title.length < 3) return { error: 'Give the quest a short name (3 characters or more).' }
  const category = body.category == null ? '' : String(body.category)
  if (category && !ACTIVITY_CATEGORIES.includes(category)) return { error: 'Pick a cause from the list.' }
  const targetHours = Number(body.targetHours)
  if (!Number.isFinite(targetHours) || targetHours < 0.5 || targetHours > 500) return { error: 'Hours must be between 0.5 and 500.' }
  const startsOn = String(body.startsOn || '')
  const endsOn = String(body.endsOn || '')
  if (!validDay(startsOn) || !validDay(endsOn)) return { error: 'Use dates like 2027-01-31 for the start and the end.' }
  if (endsOn < startsOn) return { error: 'The end date must be on or after the start date.' }
  const days = (new Date(`${endsOn}T00:00:00Z`) - new Date(`${startsOn}T00:00:00Z`)) / 86400000
  if (days > QUEST_MAX_DAYS) return { error: 'A quest can last a year at most.' }
  return { quest: { title, category, targetHours: Math.round(targetHours * 10) / 10, startsOn, endsOn } }
}

// Progress toward one quest: hours (0..) and a whole percent capped at 100.
export function questProgress(hours, targetHours) {
  const h = Math.max(0, Math.round((Number(hours) || 0) * 100) / 100)
  const t = Number(targetHours) || 0
  const percent = t > 0 ? Math.min(100, Math.floor((h / t) * 100)) : 0
  return { hours: h, percent, done: t > 0 && h >= t }
}

// ─── Daily check-in ──────────────────────────────────────────────────────
// The device sends its own local date. Accept only today give or take a day
// of the server's UTC date, so nobody fills in a month of check-ins at once.
export function acceptableCheckInDay(day, now = new Date()) {
  if (!validDay(day)) return false
  const utc = now.toISOString().slice(0, 10)
  return day >= addDays(utc, -1) && day <= addDays(utc, 1)
}

// Days in a row ending on `today` (or yesterday, so the streak doesn't look
// broken before today's check-in). `days` are 'YYYY-MM-DD' strings.
export function dayStreak(days, today) {
  const set = new Set((days || []).filter(validDay))
  if (!validDay(today)) return 0
  let cursor = set.has(today) ? today : addDays(today, -1)
  let n = 0
  while (set.has(cursor)) { n += 1; cursor = addDays(cursor, -1) }
  return n
}

// ─── Journal ─────────────────────────────────────────────────────────────
export const JOURNAL_MAX_CHARS = 4000
export const JOURNAL_MAX_ENTRIES = 1000

export function readJournalEntry(body = {}) {
  const text = cleanText(body.body, JOURNAL_MAX_CHARS)
  if (!text) return { error: 'Write something first.' }
  return { body: text }
}

// ─── Shoutouts ───────────────────────────────────────────────────────────
export const SHOUTOUT_MAX_CHARS = 280

export function readShoutout(body = {}) {
  const studentId = String(body.studentId || '')
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(studentId)) return { error: 'Pick a student.' }
  const message = cleanText(body.message, SHOUTOUT_MAX_CHARS)
  if (message.length < 2) return { error: 'Write a few kind words.' }
  return { studentId, message }
}

// ─── Photo gallery ───────────────────────────────────────────────────────
export const GALLERY_STATUSES = ['pending', 'approved', 'hidden']
export const CAPTION_MAX_CHARS = 140
export const REMOVAL_NOTE_MAX_CHARS = 300

export function readCaption(v) {
  return cleanText(v, CAPTION_MAX_CHARS)
}

// ─── Public impact page ──────────────────────────────────────────────────
// Totals only. With fewer than this many active students the count is shown
// as "fewer than N", so a tiny club's page can't point at one student.
export const PUBLIC_MIN_STUDENTS = 5

// Shapes impactFor()'s result for the public page: never names, places,
// grades or months — only hours, entries, active students and causes.
export function publicImpactShape(school, impact) {
  const active = Number(impact?.activeStudents) || 0
  return {
    school: { name: String(school?.name || '') },
    since: impact?.since || null,
    hours: Number(impact?.hours) || 0,
    entries: Number(impact?.entries) || 0,
    activeStudents: active >= PUBLIC_MIN_STUDENTS ? active : null,
    fewerThan: active >= PUBLIC_MIN_STUDENTS ? null : PUBLIC_MIN_STUDENTS,
    byCategory: (impact?.byCategory || []).map((c) => ({ name: String(c.name), hours: Number(c.hours) || 0 })),
  }
}
