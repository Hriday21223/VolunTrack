// Roster sync routes (#608), mounted at /api/roster-sync. The work is in
// server/rosterSync.js; inviting is inviteStudentsToSchool() from school.js.
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { recordAudit, AUDIT } from '../audit.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { schoolIsActive, schoolInactiveMessage, schoolActiveCols, schoolActiveSql, clubStudentCount, clubSeatProblem, CLUB_STUDENT_LIMIT } from '../plans.js'
import { inviteStudentsToSchool } from './school.js'
import { featureOnFor, featureOnForSchool } from '../featureAccess.js'
import { emitStudent } from '../webhooks.js'
import { readOneRosterUpload, parseOneRoster, planRosterSync, unlinkable, OneRosterError } from '../oneRoster.js'
import { classlinkConfigured, classlinkSections, classlinkUrl, ClassLinkError } from '../classLink.js'
import {
  googleConfigured, cleverConfigured, googleAuthUrl, googleCallback, googleCourses, cleverSections, syncSection, RosterError,
} from '../rosterSync.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})
const syncLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many roster syncs. Please try again later.' },
})

const MAX_SECTIONS_PER_SYNC = 10
const PROVIDERS = ['google', 'clever', 'classlink']
// Clever and ClassLink (#1856) sit behind their own switch.
const PARTNER_SWITCH = 'roster_sync_clever_classlink'
const ADVISERS = ['school', 'school_staff']

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

function frontendUrl() {
  const first = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).find(Boolean)
  return (first || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')
}

// The adviser's school, active (paid, or a free club), or an error response.
async function adviserSchool(req, res) {
  const { rows } = await query(
    `SELECT u.email, u.school_id, ${schoolActiveCols('s')} FROM users u JOIN schools s ON s.id = u.school_id WHERE u.id = $1`,
    [req.auth.sub],
  )
  const me = rows[0]
  if (!me) { res.status(400).json({ error: 'No school linked to your account.' }); return null }
  if (!schoolIsActive(me)) { res.status(403).json({ error: schoolInactiveMessage(me) }); return null }
  return me
}

const fail = (res, error, what) => {
  if (error instanceof RosterError || error instanceof ClassLinkError) return res.status(error.status).json({ error: error.message })
  if (error instanceof OneRosterError) return res.status(400).json({ error: error.message })
  console.error(`roster sync ${what} failed:`, error)
  return res.status(500).json({ error: 'Could not reach the roster service. Try again in a minute.' })
}

// GET /status → what can be used, whether Google is connected, and the saved classes.
router.get('/status', limiter, requireDb, requireAuth(...ADVISERS), async (req, res) => {
  try {
    const { rows: conn } = await query("SELECT 1 FROM roster_connections WHERE user_id = $1 AND provider = 'google'", [req.auth.sub])
    const { rows: me } = await query('SELECT school_id FROM users WHERE id = $1', [req.auth.sub])
    const { rows: sections } = me[0]?.school_id ? await query(
      `SELECT provider, section_id AS id, name, student_count, last_synced_at
         FROM roster_sync_sections WHERE school_id = $1 ORDER BY provider, name`,
      [me[0].school_id],
    ) : { rows: [] }
    const partners = await featureOnFor(req.auth, PARTNER_SWITCH)
    const { rows: cl } = me[0]?.school_id ? await query('SELECT classlink_base_url, classlink_token_url FROM schools WHERE id = $1', [me[0].school_id]) : { rows: [] }
    return res.json({
      google: { available: googleConfigured(), connected: conn.length > 0 },
      clever: { available: partners && cleverConfigured() },
      classlink: {
        available: partners && classlinkConfigured(),
        configured: Boolean(cl[0]?.classlink_base_url && cl[0]?.classlink_token_url),
        baseUrl: cl[0]?.classlink_base_url || '',
        tokenUrl: cl[0]?.classlink_token_url || '',
      },
      sections,
    })
  } catch (error) { return fail(res, error, 'status') }
})

// POST /google/start → { url }: the Google consent page for this adviser.
router.post('/google/start', limiter, requireDb, requireAuth(...ADVISERS), async (req, res) => {
  if (!googleConfigured()) return res.status(503).json({ error: 'Google Classroom isn’t set up on this server.' })
  try {
    if (!(await adviserSchool(req, res))) return
    return res.json({ url: await googleAuthUrl(req.auth.sub) })
  } catch (error) { return fail(res, error, 'start') }
})

// GET /google/callback — Google sends the adviser here; we send them back to Students → Add.
router.get('/google/callback', limiter, requireDb, async (req, res) => {
  const back = (q) => res.redirect(`${frontendUrl()}/school/dashboard/students/add?${q}`)
  if (req.query.error) return back('roster=cancelled')
  try {
    const userId = await googleCallback({ code: req.query.code, state: req.query.state })
    recordAudit({ auth: { sub: userId } }, { action: AUDIT.ROSTER_CONNECTED, objectType: 'roster_connection', objectId: 'google' })
    return back('roster=google')
  } catch (error) {
    if (!(error instanceof RosterError)) console.error('roster sync callback failed:', error)
    return back(`roster=error&msg=${encodeURIComponent(error instanceof RosterError ? error.message : 'Could not connect Google Classroom.')}`)
  }
})

// DELETE /google — forget the connection (and its saved token).
router.delete('/google', limiter, requireDb, requireAuth(...ADVISERS), async (req, res) => {
  try {
    await query("DELETE FROM roster_connections WHERE user_id = $1 AND provider = 'google'", [req.auth.sub])
    return res.json({ ok: true })
  } catch (error) { return fail(res, error, 'disconnect') }
})

router.get('/google/courses', limiter, requireDb, requireAuth(...ADVISERS), async (req, res) => {
  if (!googleConfigured()) return res.status(503).json({ error: 'Google Classroom isn’t set up on this server.' })
  try {
    return res.json({ courses: await googleCourses(req.auth.sub) })
  } catch (error) { return fail(res, error, 'courses') }
})

// Clever and ClassLink: the switch first (403), then the keys (503).
async function partnerGate(req, res, provider) {
  if (!(await featureOnFor(req.auth, PARTNER_SWITCH))) { res.status(403).json({ error: 'This feature is turned off.', featureOff: PARTNER_SWITCH }); return false }
  if (provider === 'clever' && !cleverConfigured()) { res.status(503).json({ error: 'Clever isn’t set up on this server.' }); return false }
  if (provider === 'classlink' && !classlinkConfigured()) { res.status(503).json({ error: 'ClassLink isn’t set up on this server.' }); return false }
  return true
}

async function classlinkConf(schoolId) {
  const { rows } = await query('SELECT classlink_base_url, classlink_token_url FROM schools WHERE id = $1', [schoolId])
  if (!rows[0]?.classlink_base_url || !rows[0]?.classlink_token_url) return null
  return { baseUrl: rows[0].classlink_base_url, tokenUrl: rows[0].classlink_token_url }
}

router.get('/clever/sections', limiter, requireDb, requireAuth(...ADVISERS), async (req, res) => {
  if (!(await partnerGate(req, res, 'clever'))) return
  try {
    const me = await adviserSchool(req, res)
    if (!me) return
    return res.json({ sections: await cleverSections(me.email) })
  } catch (error) { return fail(res, error, 'sections') }
})

router.get('/classlink/sections', limiter, requireDb, requireAuth(...ADVISERS), async (req, res) => {
  if (!(await partnerGate(req, res, 'classlink'))) return
  try {
    const me = await adviserSchool(req, res)
    if (!me) return
    const conf = await classlinkConf(me.school_id)
    if (!conf) return res.status(409).json({ error: 'Save your ClassLink addresses first.' })
    return res.json({ sections: await classlinkSections(conf, me.email) })
  } catch (error) { return fail(res, error, 'classlink sections') }
})

// PUT /classlink/config { baseUrl, tokenUrl } — main school account. Addresses only, no secrets.
router.put('/classlink/config', limiter, requireDb, requireAuth('school'), async (req, res) => {
  if (!(await partnerGate(req, res, 'classlink'))) return
  try {
    const clear = !req.body?.baseUrl && !req.body?.tokenUrl
    const baseUrl = clear ? null : classlinkUrl(req.body?.baseUrl, 'OneRoster address')
    const tokenUrl = clear ? null : classlinkUrl(req.body?.tokenUrl, 'token address')
    const me = await adviserSchool(req, res)
    if (!me) return
    await query('UPDATE schools SET classlink_base_url = $2, classlink_token_url = $3 WHERE id = $1', [me.school_id, baseUrl, tokenUrl])
    recordAudit(req, { action: AUDIT.ROSTER_CONNECTED, schoolId: me.school_id, objectType: 'roster_connection', objectId: 'classlink', meta: { cleared: clear } })
    return res.json({ ok: true, baseUrl: baseUrl || '', tokenUrl: tokenUrl || '' })
  } catch (error) { return fail(res, error, 'classlink config') }
})

// POST /sync { provider, sections: [{ id, name }] } — invite each class's students.
router.post('/sync', syncLimiter, requireDb, requireAuth(...ADVISERS), async (req, res) => {
  const provider = req.body?.provider
  const sections = Array.isArray(req.body?.sections) ? req.body.sections : []
  if (!PROVIDERS.includes(provider)) return res.status(400).json({ error: 'Pick Google Classroom or Clever.' })
  if (sections.length === 0) return res.status(400).json({ error: 'Pick at least one class.' })
  if (sections.length > MAX_SECTIONS_PER_SYNC) return res.status(400).json({ error: `Pick up to ${MAX_SECTIONS_PER_SYNC} classes at a time.` })
  if (provider === 'google' && !googleConfigured()) return res.status(503).json({ error: 'Google Classroom isn’t set up on this server.' })
  if (provider !== 'google' && !(await partnerGate(req, res, provider))) return
  try {
    const me = await adviserSchool(req, res)
    if (!me) return
    const classlink = provider === 'classlink' ? await classlinkConf(me.school_id) : null
    if (provider === 'classlink' && !classlink) return res.status(409).json({ error: 'Save your ClassLink addresses first.' })
    const results = []
    for (const s of sections) {
      if (!s || typeof s.id !== 'string' || !s.id || s.id.length > 100) continue
      results.push(await syncSection({
        userId: req.auth.sub, schoolId: me.school_id, provider, sectionId: s.id, sectionName: String(s.name || '').slice(0, 200), adviserEmail: me.email, invite: inviteStudentsToSchool, classlink,
      }))
    }
    recordAudit(req, {
      action: AUDIT.ROSTER_SYNCED, schoolId: me.school_id, objectType: 'roster_sync', objectId: provider,
      meta: { sections: results.length, found: results.reduce((n, r) => n + r.found, 0) },
    })
    return res.json({ ok: true, results })
  } catch (error) { return fail(res, error, 'sync') }
})

// POST /internal/run { dryRun? } — nightly: re-sync every saved class whose
// adviser is still connected (Google) or still at the school (Clever).
router.post('/internal/run', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  const dryRun = req.body?.dryRun === true
  try {
    const { rows } = await query(
      `SELECT r.school_id, r.provider, r.section_id, r.name, r.user_id, u.email
         FROM roster_sync_sections r
         JOIN users u ON u.id = r.user_id AND u.school_id = r.school_id AND u.role IN ('school', 'school_staff')
         JOIN schools s ON s.id = r.school_id AND ${schoolActiveSql('s')}
        WHERE r.last_synced_at < now() - interval '20 hours'
          AND (r.provider IN ('clever', 'classlink') OR EXISTS (SELECT 1 FROM roster_connections c WHERE c.user_id = r.user_id AND c.provider = 'google'))
        ORDER BY r.last_synced_at
        LIMIT 200`,
    )
    const keyed = rows.filter((r) => (r.provider === 'google' ? googleConfigured() : r.provider === 'clever' ? cleverConfigured() : classlinkConfigured()))
    const runnable = []
    for (const r of keyed) {
      if (r.provider === 'google' || (await featureOnForSchool(r.school_id, PARTNER_SWITCH))) runnable.push(r)
    }
    if (dryRun) return res.json({ ok: true, dryRun, due: runnable.length })
    let synced = 0
    let failed = 0
    for (const r of runnable) {
      try {
        const classlink = r.provider === 'classlink' ? await classlinkConf(r.school_id) : null
        if (r.provider === 'classlink' && !classlink) continue
        await syncSection({ userId: r.user_id, schoolId: r.school_id, provider: r.provider, sectionId: r.section_id, sectionName: r.name, adviserEmail: r.email, invite: inviteStudentsToSchool, classlink })
        synced += 1
      } catch (error) {
        failed += 1
        console.error('nightly roster sync failed:', r.provider, r.section_id, error.message)
      }
    }
    return res.json({ ok: true, due: runnable.length, synced, failed })
  } catch (error) {
    console.error('roster sync run failed:', error)
    return res.status(500).json({ error: 'Roster sync failed.' })
  }
})

// --- OneRoster CSV (#1856) ---------------------------------------------------
// The school's main account uploads its SIS export; /preview says what would
// happen and changes nothing, /apply re-reads the same files and does it. The
// files are never stored: only the sourcedId → account mapping and the counts.

const ROSTER_SWITCH = 'roster_sync'

// The main account's school, active and with the switch on, or an error response.
async function oneRosterSchool(req, res) {
  if (!(await featureOnFor(req.auth, ROSTER_SWITCH))) { res.status(403).json({ error: 'This feature is turned off.', featureOff: ROSTER_SWITCH }); return null }
  const { rows } = await query(
    `SELECT u.school_id, s.plan, s.roster_last_sync, ${schoolActiveCols('s')} FROM users u JOIN schools s ON s.id = u.school_id WHERE u.id = $1`,
    [req.auth.sub],
  )
  const me = rows[0]
  if (!me) { res.status(400).json({ error: 'No school linked to your account.' }); return null }
  if (!schoolIsActive(me)) { res.status(403).json({ error: schoolInactiveMessage(me) }); return null }
  return me
}

// Reads the upload and plans the sync. Reads the school's roster, so callers audit.
async function planFromUpload(req, me) {
  const texts = readOneRosterUpload({ zip: req.body?.zip, files: req.body?.files })
  const orgId = typeof req.body?.orgId === 'string' && req.body.orgId ? req.body.orgId.slice(0, 255) : null
  const parsed = parseOneRoster(texts, { orgId })
  const { rows: links } = await query('SELECT source_id, user_id FROM roster_source_links WHERE school_id = $1 AND user_id IS NOT NULL', [me.school_id])
  const emails = parsed.students.map((s) => s.email)
  const linkedIds = links.map((l) => l.user_id)
  const { rows: accounts } = await query(
    `SELECT id, email, name, role, school_id FROM users
      WHERE email_key(email) IN (SELECT email_key(e) FROM unnest($1::text[]) AS e) OR id = ANY($2)`,
    [emails, linkedIds],
  )
  const seatsLeft = me.plan === 'club' ? Math.max(0, CLUB_STUDENT_LIMIT - (await clubStudentCount(me.school_id))) : null
  const plan = planRosterSync(parsed.students, accounts, links, me.school_id, { seatsLeft })
  return { parsed, plan, orgId }
}

// GET /oneroster/status → the last sync's summary (counts only).
router.get('/oneroster/status', limiter, requireDb, requireAuth('school'), async (req, res) => {
  try {
    const me = await oneRosterSchool(req, res)
    if (!me) return
    return res.json({ lastSync: me.roster_last_sync || null })
  } catch (error) { return fail(res, error, 'oneroster status') }
})

// POST /oneroster/preview { zip?: base64, files?: { 'users.csv': text, … }, orgId? }
router.post('/oneroster/preview', syncLimiter, requireDb, requireAuth('school'), async (req, res) => {
  try {
    const me = await oneRosterSchool(req, res)
    if (!me) return
    const { parsed, plan } = await planFromUpload(req, me)
    recordAudit(req, { action: AUDIT.STUDENT_LIST_READ, schoolId: me.school_id, objectType: 'roster_check', objectId: 'oneroster', meta: { students: parsed.students.length, ...plan.counts } })
    return res.json({
      version: parsed.version,
      orgs: parsed.orgs,
      skipped: parsed.skipped,
      total: parsed.students.length,
      counts: plan.counts,
      lists: plan.lists,
      seatsLeft: plan.seatsLeft,
      overSeats: plan.overSeats,
      seatProblem: plan.toInvite.length === 0 && plan.overSeats > 0 ? await clubSeatProblem(me.school_id) : null,
    })
  } catch (error) { return fail(res, error, 'oneroster preview') }
})

// POST /oneroster/apply { …same upload, unlink?: [userId] } — invite the new
// students (the same path as Invite a whole class), remember the sourcedIds
// and, only for students the adviser ticked, unlink those who left.
router.post('/oneroster/apply', syncLimiter, requireDb, requireAuth('school'), async (req, res) => {
  try {
    const me = await oneRosterSchool(req, res)
    if (!me) return
    const { parsed, plan, orgId } = await planFromUpload(req, me)
    const invited = plan.toInvite.length ? await inviteStudentsToSchool(req.auth.sub, { students: plan.toInvite }) : { invited: 0, emailed: 0 }
    if (!invited) return res.status(404).json({ error: 'School not found.' })

    for (const l of plan.toLink) {
      await query(
        `INSERT INTO roster_source_links (school_id, source_id, email, user_id, seen_at) VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (school_id, source_id) DO UPDATE SET email = EXCLUDED.email, user_id = COALESCE(EXCLUDED.user_id, roster_source_links.user_id), seen_at = now()`,
        [me.school_id, l.sourceId, l.email, l.userId],
      )
    }

    const unlinkIds = unlinkable(plan, req.body?.unlink)
    let unlinked = 0
    for (const userId of unlinkIds) {
      // Before the change, so the student is still on the school's list to describe.
      await emitStudent('student.left', userId, me.school_id)
      await query('DELETE FROM club_members WHERE user_id = $2 AND club_id IN (SELECT id FROM school_clubs WHERE school_id = $1)', [me.school_id, userId])
      const { rowCount } = await query("UPDATE users SET school_id = NULL WHERE id = $2 AND school_id = $1 AND role = 'student'", [me.school_id, userId])
      if (!rowCount) continue
      unlinked += 1
      await query('DELETE FROM roster_source_links WHERE school_id = $1 AND user_id = $2', [me.school_id, userId])
      recordAudit(req, { action: AUDIT.ROSTER_STUDENT_UNLINKED, schoolId: me.school_id, objectType: 'user', objectId: userId, meta: { source: 'oneroster' } })
    }

    const summary = {
      at: new Date().toISOString(),
      source: 'oneroster',
      version: parsed.version,
      orgId,
      total: parsed.students.length,
      counts: plan.counts,
      invited: invited.invited || 0,
      emailed: invited.emailed || 0,
      recentlyEmailed: invited.recentlyEmailed || 0,
      atAnotherSchool: invited.atAnotherSchool || 0,
      overSeats: plan.overSeats,
      unlinked,
    }
    await query('UPDATE schools SET roster_last_sync = $2 WHERE id = $1', [me.school_id, JSON.stringify(summary)])
    recordAudit(req, { action: AUDIT.ROSTER_SYNCED, schoolId: me.school_id, objectType: 'roster_sync', objectId: 'oneroster', meta: { ...plan.counts, invited: summary.invited, emailed: summary.emailed, unlinked } })
    return res.json({ ok: true, summary })
  } catch (error) { return fail(res, error, 'oneroster apply') }
})

export default router
