// The public API (#622), /api/v1. Server-to-server only: mounted in server.js
// ahead of the CORS middleware, so no browser page can call it with a key.
// Every request needs an API key (server/apiKeys.js); errors use
// { error: { code, message } }. Data readers are in server/apiV1Data.js.
import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { authenticateApiKey, apiError, requireScope, SCOPES_BY_OWNER, KEY_LIMIT_PER_WINDOW, KEY_LIMIT_WINDOW_MINUTES } from '../apiKeys.js'
import { recordAudit, AUDIT } from '../audit.js'
import { openApiSpec } from '../openapi.js'
import { emailApiBase } from '../email.js'
import { rangeFromQuery, PERIODS } from '../impact.js'
import { taskClosedOut } from '../taskCohosts.js'
import { tellStudentHoursReviewed } from './school.js'
import { readDecision, readNewHours, decideHours, addHours, WriteError } from '../apiV1Write.js'
import {
  schoolIdsFor, pageSize, isDate, listStudents, getStudent, listHours, progress, progressSummary,
  impact, schoolTotals, schoolsFor, listEvents, ownsEvent, eventSignups, SAMPLE,
  listRemovals, syncedAt, REMOVALS_DAYS, approvedHoursByStudent,
} from '../apiV1Data.js'
import { hoursReport } from '../helperRoles.js'
import { dropPrototypeKeys } from '../inputSafety.js'
import { addressKey } from '../addressKey.js'

const router = express.Router()

router.use((req, res, next) => {
  if (!hasDatabase()) return apiError(res, 503, 'unavailable', 'The API is not available on this server.')
  res.set('Cache-Control', 'no-store')
  next()
})
// The spec needs no key, so tools can read it (#622 part 4).
router.get('/openapi.json', (_req, res) => { res.set('Cache-Control', 'public, max-age=3600'); res.json(openApiSpec(emailApiBase())) })
router.use(express.json({ limit: '256kb', reviver: dropPrototypeKeys }))
// Per address, before the key check, so guessing keys is slow. Always req.ip
// (#1398): calls through the website carry the caller's real address there
// (#1388, server/siteProxy.js), and on a direct call the first entry of
// X-Forwarded-For is whatever the caller typed, so it can't pick a new
// address for every try.
const callerAddress = (req) => addressKey(req.ip) // IPv6 by its /64 (#1400)
router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1200,
  keyGenerator: (req) => `ip:${callerAddress(req)}`,
  standardHeaders: false,
  legacyHeaders: false,
  handler: (req, res) => apiError(res, 429, 'rate_limited', 'Too many requests. Try again shortly.'),
}))
// The sandbox (#1380): /api/v1/sandbox/<endpoint> needs no key and answers
// like a test key (sample data only), for the Try it box on /developers. It
// never reads or writes real records: every handler returns SAMPLE data when
// mode is 'test' before touching the database. ?as=school|organization|organizer.
export const SANDBOX_OWNERS = ['school', 'organization', 'organizer']
export function sandboxKey(as) {
  const ownerType = SANDBOX_OWNERS.includes(as) ? as : 'school'
  return { id: 'sandbox', ownerType, ownerId: 'sandbox', scopes: [...SCOPES_BY_OWNER[ownerType]], mode: 'test', name: 'Sandbox', sandbox: true }
}
router.use((req, res, next) => {
  if (req.path !== '/sandbox' && !req.path.startsWith('/sandbox/')) return authenticateApiKey(req, res, next)
  if (req.method !== 'GET') return apiError(res, 405, 'read_only', 'The sandbox only answers GET requests.')
  req.apiKey = sandboxKey(String(req.query.as || ''))
  req.url = req.url.slice('/sandbox'.length) || '/'
  next()
})
// Per key, not per IP: an integration on a shared host shouldn't starve another.
// The sandbox is shared by everyone, so it counts per address instead.
router.use(rateLimit({
  windowMs: KEY_LIMIT_WINDOW_MINUTES * 60 * 1000,
  max: (req) => (req.apiKey.sandbox ? 120 : KEY_LIMIT_PER_WINDOW),
  requestPropertyName: 'keyRateLimit', // read by the usage counter (#1857)
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => (req.apiKey.sandbox ? `sandbox:${callerAddress(req)}` : req.apiKey.id),
  handler: (req, res) => apiError(res, 429, 'rate_limited', 'Too many requests for this key. Slow down and try again shortly.'),
}))

// GET /api/v1/me — who this key belongs to and what it may do.
router.get('/me', async (req, res) => {
  const k = req.apiKey
  if (k.sandbox) {
    const name = { school: 'Sample High School', organization: 'Sample School District', organizer: 'Sample Food Bank' }[k.ownerType]
    return res.json({ key: { id: k.id, name: k.name, mode: k.mode, scopes: k.scopes }, owner: { type: k.ownerType, id: 'sandbox', name } })
  }
  try {
    let owner = { type: k.ownerType, id: k.ownerId, name: null }
    if (k.ownerType === 'school') owner.name = (await query('SELECT name FROM schools WHERE id = $1', [k.ownerId])).rows[0]?.name ?? null
    else if (k.ownerType === 'organization') owner.name = (await query('SELECT name FROM organizations WHERE id = $1', [k.ownerId])).rows[0]?.name ?? null
    else owner.name = (await query('SELECT name FROM users WHERE id = $1', [k.ownerId])).rows[0]?.name ?? null
    return res.json({ key: { id: k.id, name: k.name, mode: k.mode, scopes: k.scopes }, owner })
  } catch (error) {
    console.error('api v1 me failed:', error)
    return apiError(res, 500, 'server_error', 'Something went wrong.')
  }
})


const isTest = (req) => req.apiKey.mode === 'test'
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res) } catch (error) {
    // The route pattern, not req.path: the path is the caller's text.
    console.error('api v1 request failed:', req.method, req.route?.path || 'unknown route', error)
    apiError(res, 500, 'server_error', 'Something went wrong.')
  }
}
// Schools and organizations only: the student data endpoints.
const forSchools = (req, res, next) => {
  if (!['school', 'organization'].includes(req.apiKey.ownerType)) return apiError(res, 403, 'wrong_owner', 'This endpoint is for school and organization keys.')
  next()
}
// Organizers only: their events.
const forOrganizers = (req, res, next) => {
  if (req.apiKey.ownerType !== 'organizer') return apiError(res, 403, 'wrong_owner', 'This endpoint is for event organizer keys.')
  next()
}
// Every read of students' records goes in the audit trail (#146), against the
// person who made the key; never awaited.
function audit(req, action, meta, extra = {}) {
  recordAudit(req, {
    action,
    schoolId: req.apiKey.ownerType === 'school' ? req.apiKey.ownerId : null,
    organizationId: req.apiKey.ownerType === 'organization' ? req.apiKey.ownerId : null,
    objectType: 'api_key',
    objectId: req.apiKey.id,
    meta,
    ...extra,
  })
}
// ?schoolId= narrows an organization's request to one of its schools.
async function scope(req, res) {
  const ids = await schoolIdsFor(req.apiKey)
  const one = req.query.schoolId ? String(req.query.schoolId) : null
  if (one && !ids.includes(one)) { apiError(res, 404, 'not_found', 'No such school for this key.'); return null }
  return { ids, one }
}
// ?updatedSince= (#1384): an ISO time; null when absent, false (answered) when bad.
function readSince(req, res, name = 'updatedSince') {
  const v = req.query[name]
  if (v == null || v === '') return null
  if (Number.isNaN(Date.parse(String(v)))) { apiError(res, 400, 'invalid_parameter', `${name} must be an ISO 8601 time.`); return false }
  return new Date(String(v)).toISOString()
}
function badDates(req, res) {
  for (const f of ['from', 'to']) {
    if (req.query[f] != null && !isDate(req.query[f])) { apiError(res, 400, 'invalid_parameter', `${f} must be a date like 2026-01-31.`); return true }
  }
  if (req.query.from && req.query.to && req.query.from > req.query.to) { apiError(res, 400, 'invalid_parameter', 'from must be on or before to.'); return true }
  return false
}

// GET /v1/schools — the schools this key covers.
router.get('/schools', forSchools, wrap(async (req, res) => {
  if (isTest(req)) return res.json({ data: SAMPLE.schools })
  const ids = await schoolIdsFor(req.apiKey)
  return res.json({ data: await schoolsFor(ids) })
}))

// GET /v1/students?limit=&cursor=&schoolId=
router.get('/students', forSchools, requireScope('students:read'), wrap(async (req, res) => {
  const updatedSince = readSince(req, res)
  if (updatedSince === false) return
  const stamp = updatedSince ? { syncedAt: isTest(req) ? new Date(Date.now() - 60_000).toISOString() : await syncedAt() } : {}
  if (isTest(req)) return res.json({ data: SAMPLE.students, nextCursor: null, ...stamp })
  const sc = await scope(req, res)
  if (!sc) return
  const page = await listStudents(sc.ids, { limit: pageSize(req.query), cursor: req.query.cursor, schoolId: sc.one, updatedSince })
  audit(req, AUDIT.API_STUDENTS_READ, { count: page.data.length })
  return res.json({ ...page, ...stamp })
}))

router.get('/students/:id', forSchools, requireScope('students:read'), wrap(async (req, res) => {
  if (isTest(req)) {
    const s = SAMPLE.students.find((x) => x.id === req.params.id)
    return s ? res.json({ data: s }) : apiError(res, 404, 'not_found', 'No such student for this key.')
  }
  const student = await getStudent(await schoolIdsFor(req.apiKey), req.params.id)
  if (!student) return apiError(res, 404, 'not_found', 'No such student for this key.')
  audit(req, AUDIT.API_STUDENTS_READ, { count: 1, studentId: student.id })
  return res.json({ data: student })
}))

const STATUSES = ['unconfirmed', 'approved', 'rejected']
async function hoursHandler(req, res, studentId) {
  if (badDates(req, res)) return
  const status = req.query.status ? String(req.query.status) : null
  if (status && !STATUSES.includes(status)) return apiError(res, 400, 'invalid_parameter', 'status must be unconfirmed, approved or rejected.')
  const createdSince = req.query.createdSince ? String(req.query.createdSince) : null
  if (createdSince && Number.isNaN(Date.parse(createdSince))) return apiError(res, 400, 'invalid_parameter', 'createdSince must be an ISO 8601 time.')
  const updatedSince = readSince(req, res)
  if (updatedSince === false) return
  // Taken before the read, so a change made while we read is in the next pull.
  const stamp = updatedSince ? { syncedAt: isTest(req) ? new Date(Date.now() - 60_000).toISOString() : await syncedAt() } : {}
  if (isTest(req)) {
    const data = SAMPLE.hours.filter((h) => (!studentId || h.studentId === studentId) && (!status || h.status === status))
    return res.json({ data, nextCursor: null, ...stamp })
  }
  const sc = await scope(req, res)
  if (!sc) return
  const ids = sc.one ? [sc.one] : sc.ids
  if (studentId && !(await getStudent(ids, studentId))) return apiError(res, 404, 'not_found', 'No such student for this key.')
  const page = await listHours(ids, {
    limit: pageSize(req.query), cursor: req.query.cursor, from: req.query.from, to: req.query.to, status, studentId, createdSince, updatedSince,
  })
  audit(req, AUDIT.API_HOURS_READ, { count: page.data.length, ...(studentId ? { studentId } : {}) })
  return res.json({ ...page, ...stamp })
}
// GET /v1/hours?from=&to=&status=&studentId=&createdSince=&limit=&cursor=&schoolId=
router.get('/hours', forSchools, requireScope('hours:read'), wrap((req, res) => hoursHandler(req, res, req.query.studentId ? String(req.query.studentId) : null)))
router.get('/students/:id/hours', forSchools, requireScope('hours:read'), wrap((req, res) => hoursHandler(req, res, req.params.id)))

// GET /v1/removed?since=&type=hours|student&limit=&cursor=&schoolId= (#1384):
// what to delete on your side since a time: entries deleted, and students who
// left, moved or were deleted (their entries are listed too). Only the kinds
// the key may read. Kept 90 days; older than that, pull everything again.
router.get('/removed', forSchools, wrap(async (req, res) => {
  const since = readSince(req, res, 'since')
  if (since === false) return
  if (!since) return apiError(res, 400, 'invalid_parameter', 'since is required: the syncedAt from your last pull.')
  if (Date.parse(since) < Date.now() - REMOVALS_DAYS * 86400_000) return apiError(res, 400, 'since_too_old', `Removals are kept ${REMOVALS_DAYS} days. Pull everything again instead.`)
  const allowed = [['student', 'students:read'], ['hours', 'hours:read']].filter(([, sc]) => req.apiKey.scopes.includes(sc)).map(([k]) => k)
  const type = req.query.type ? String(req.query.type) : null
  if (type && !['hours', 'student'].includes(type)) return apiError(res, 400, 'invalid_parameter', 'type must be hours or student.')
  const kinds = type ? allowed.filter((k) => k === type) : allowed
  if (kinds.length === 0) return apiError(res, 403, 'missing_scope', type === 'student' ? 'This key needs the "students:read" permission.' : 'This key needs the "hours:read" or "students:read" permission.')
  const stamp = { syncedAt: isTest(req) ? new Date(Date.now() - 60_000).toISOString() : await syncedAt() }
  if (isTest(req)) return res.json({ data: SAMPLE.removed.filter((r) => kinds.includes(r.type)), nextCursor: null, ...stamp })
  const sc = await scope(req, res)
  if (!sc) return
  const page = await listRemovals(sc.one ? [sc.one] : sc.ids, { since, kinds, limit: pageSize(req.query), cursor: req.query.cursor })
  return res.json({ ...page, ...stamp })
}))

// Writes (#1382, hours:write): at most 120 a key every 15 minutes, on top of
// the per-key limit. The sandbox is GET-only, so it never gets here.
const writeLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: (req) => `w:${req.apiKey.id}`,
  handler: (req, res) => apiError(res, 429, 'rate_limited', 'Too many changes for this key. Slow down and try again shortly.'),
})
const writeWrap = (fn) => wrap(async (req, res) => {
  try { await fn(req, res) } catch (error) {
    if (!(error instanceof WriteError)) throw error
    return res.status(error.status).json({ error: { code: error.code, message: error.message, ...(error.existingId ? { existingId: error.existingId } : {}) } })
  }
})
function decide(decision) {
  return writeWrap(async (req, res) => {
    const note = readDecision(decision, req.body)
    const out = await decideHours(req.apiKey, await schoolIdsFor(req.apiKey), req.params.id, decision, note, req.auth?.sub || null)
    if (out.userId) {
      audit(req, AUDIT.API_HOURS_REVIEWED, { decision, logId: req.params.id }, { subjectUserId: out.userId, schoolId: out.schoolId })
      tellStudentHoursReviewed({ userId: out.userId, schoolId: out.schoolId, approved: decision === 'approve', entries: [out.entry], note })
    }
    return res.json({ data: out.data })
  })
}
// POST /v1/hours/:id/approve { note? } and /reject { note } — waiting entries only.
router.post('/hours/:id/approve', forSchools, requireScope('hours:write'), writeLimit, decide('approve'))
router.post('/hours/:id/reject', forSchools, requireScope('hours:write'), writeLimit, decide('reject'))
// POST /v1/hours { studentId, date, hours, activity, category?, place?, notes? } — added approved.
router.post('/hours', forSchools, requireScope('hours:write'), writeLimit, writeWrap(async (req, res) => {
  const entry = readNewHours(req.body)
  const out = await addHours(req.apiKey, await schoolIdsFor(req.apiKey), entry, req.auth?.sub || null)
  if (out.schoolId) audit(req, AUDIT.API_HOURS_ADDED, { logId: out.data.id, hours: entry.hours }, { subjectUserId: entry.studentId, schoolId: out.schoolId })
  return res.status(201).json({ data: out.data })
}))

// GET /v1/progress?schoolId= — per student, toward the school's requirement.
router.get('/progress', forSchools, requireScope('progress:read'), wrap(async (req, res) => {
  if (isTest(req)) return res.json({ data: SAMPLE.progress })
  const sc = await scope(req, res)
  if (!sc) return
  const data = await progress(sc.ids, { schoolId: sc.one })
  audit(req, AUDIT.API_STUDENTS_READ, { count: data.length, what: 'progress' })
  return res.json({ data })
}))

// GET /v1/progress/summary — counts only.
router.get('/progress/summary', forSchools, requireScope('progress:read'), wrap(async (req, res) => {
  if (isTest(req)) return res.json({ data: progressSummary(SAMPLE.progress) })
  const sc = await scope(req, res)
  if (!sc) return
  return res.json({ data: progressSummary(await progress(sc.ids, { schoolId: sc.one })) })
}))

// GET /v1/reports/impact?period=year|all or ?from=&to= — counts only (#563, #610).
router.get('/reports/impact', forSchools, requireScope('reports:read'), wrap(async (req, res) => {
  const range = rangeFromQuery(req.query)
  if (range?.error) return apiError(res, 400, 'invalid_parameter', range.error)
  const period = PERIODS.includes(req.query.period) ? req.query.period : 'year'
  if (isTest(req)) return res.json({ data: { ...SAMPLE.impact, schools: req.apiKey.ownerType === 'organization' ? SAMPLE.schoolTotals : undefined } })
  const sc = await scope(req, res)
  if (!sc) return
  const ids = sc.one ? [sc.one] : sc.ids
  const data = await impact(ids, period, range)
  if (req.apiKey.ownerType === 'organization' && !sc.one) data.schools = await schoolTotals(ids, period, range)
  return res.json({ data })
}))

// GET /v1/reports/hours?from=&to=&schoolId= (#1801) — per student, approved
// hours and entries by student id, as CSV-like JSON: { columns, rows, totals }.
// No names or emails: match rows to your own records by studentId or
// studentIdNumber. Audited like every read of students' records.
router.get('/reports/hours', forSchools, requireScope('reports:read'), wrap(async (req, res) => {
  if (badDates(req, res)) return
  const range = { from: req.query.from ? String(req.query.from) : null, to: req.query.to ? String(req.query.to) : null }
  if (isTest(req)) return res.json({ data: { ...range, ...hoursReport(SAMPLE.hoursReport) } })
  const sc = await scope(req, res)
  if (!sc) return
  const data = hoursReport(await approvedHoursByStudent(sc.ids, { schoolId: sc.one, ...range }))
  audit(req, AUDIT.API_HOURS_READ, { count: data.rows.length, what: 'hours_report' })
  return res.json({ data: { ...range, ...data } })
}))

// GET /v1/events?from=&to=&limit=&cursor= — the organizer's own events.
router.get('/events', forOrganizers, requireScope('events:read'), wrap(async (req, res) => {
  if (badDates(req, res)) return
  if (isTest(req)) return res.json({ data: SAMPLE.events, nextCursor: null })
  return res.json(await listEvents(req.apiKey.ownerId, { from: req.query.from, to: req.query.to, limit: pageSize(req.query), cursor: req.query.cursor }))
}))

// GET /v1/events/:id/signups — volunteers as first name + last initial.
router.get('/events/:id/signups', forOrganizers, requireScope('events:read'), wrap(async (req, res) => {
  if (isTest(req)) return req.params.id === 'pt_sample_1' ? res.json({ data: SAMPLE.signups }) : apiError(res, 404, 'not_found', 'No such event for this key.')
  if (!(await ownsEvent(req.apiKey.ownerId, req.params.id))) return apiError(res, 404, 'not_found', 'No such event for this key.')
  // Closed out (#865): a signed-off event no longer names its volunteers.
  if (await taskClosedOut(req.params.id)) return apiError(res, 409, 'event_closed', 'This event is signed off, so its volunteers are no longer shown.')
  return res.json({ data: await eventSignups(req.params.id) })
}))

// GET /v1/events/:id/attendance — approved volunteers and whether they came.
router.get('/events/:id/attendance', forOrganizers, requireScope('events:read'), wrap(async (req, res) => {
  const pick = (rows) => rows.filter((r) => r.status === 'approved').map(({ id, volunteer, shift, attendance, checkedInAt, checkedOutAt }) => ({ id, volunteer, shift, attendance, checkedInAt, checkedOutAt }))
  if (isTest(req)) return req.params.id === 'pt_sample_1' ? res.json({ data: pick(SAMPLE.signups) }) : apiError(res, 404, 'not_found', 'No such event for this key.')
  if (!(await ownsEvent(req.apiKey.ownerId, req.params.id))) return apiError(res, 404, 'not_found', 'No such event for this key.')
  // Closed out (#865): a signed-off event no longer names its volunteers.
  if (await taskClosedOut(req.params.id)) return apiError(res, 409, 'event_closed', 'This event is signed off, so its volunteers are no longer shown.')
  return res.json({ data: pick(await eventSignups(req.params.id)) })
}))

router.use((req, res) => apiError(res, 404, 'not_found', `No endpoint ${req.method} /api/v1${req.path}.`))

export default router
