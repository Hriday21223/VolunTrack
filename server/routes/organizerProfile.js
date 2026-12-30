import { isObjectionable, OBJECTIONABLE_MESSAGE } from '../contentFilter.js'
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import validator from 'validator'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { TASK_CATEGORIES } from './school.js'
import { SPOTS_USED_SQL } from '../spots.js'
import { parseImage } from './helpDesk.js'
import { randomBytes } from 'crypto'
import { cleanMission, cleanContactPrefs, verifiedKind, MAX_LOGO_BYTES } from '../organizerProfileRules.js'
import { extrasFor } from './organizerExtras.js'

// Organizer profiles: anyone who posts volunteer tasks can describe
// themselves in Settings (About, an optional https website, causes), and
// signed-in students see it on /organizers/:id with the organizer's upcoming
// tasks, rating and the volunteer hours given at their tasks. Mounted at
// /api/school/organizers, ahead of /api/school.
//
// Same rules as the task list (report and block, #358): nothing for an
// organizer the admin suspended, or when either side blocked the other —
// those answer 404, the same as an id that isn't an organizer at all. No
// email or other private field ever leaves here; hours are a single total.

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

export const MAX_ABOUT = 500
const MAX_WEBSITE = 200
const MAX_TASKS = 20
// Roles that can post volunteer tasks from the app (My Tasks, school dashboard).
const EDITOR_ROLES = ['student', 'volunteer', 'school', 'school_staff', 'org', 'admin']
const NOT_FOUND = { error: 'Organizer not found.' }

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// https only, a real host name, no user:password@ part. Returns the cleaned
// value, null for "no website", or undefined when it isn't acceptable.
export function cleanWebsite(raw) {
  if (raw == null) return null
  if (typeof raw !== 'string') return undefined
  const v = raw.trim()
  if (!v) return null
  if (v.length > MAX_WEBSITE) return undefined
  if (!/^https:\/\//i.test(v)) return undefined
  if (!validator.isURL(v, { protocols: ['https'], require_protocol: true, require_tld: true, disallow_auth: true, allow_underscores: false })) return undefined
  return v
}

const profileOut = (r) => ({
  about: r.organizer_about || '',
  website: r.organizer_website || '',
  causes: r.organizer_causes || [],
  mission: r.organizer_mission || '',
  contactPrefs: r.organizer_contact_prefs || [],
  logoId: r.organizer_logo_id || null,
})

const PROFILE_COLS = 'organizer_about, organizer_website, organizer_causes, organizer_mission, organizer_contact_prefs, organizer_logo_id'

// What the verified badge (#1796) needs: the account's kind and whether our
// team set up and is paid by its school or organization, or an admin verified
// a Task Maker as a partner nonprofit (#1801) (verifiedKind()).
const VERIFIED_COLS = (u) => `${u}.role, ${u}.verified_partner_at,
  (SELECT o.payment_status = 'paid' FROM organizations o WHERE o.id = ${u}.organization_id) AS org_paid,
  (SELECT s.plan FROM schools s WHERE s.id = ${u}.school_id) AS school_plan,
  (SELECT s.payment_status = 'paid' FROM schools s WHERE s.id = ${u}.school_id) AS school_paid,
  (SELECT o.payment_status = 'paid' FROM schools s JOIN organizations o ON o.id = s.organization_id WHERE s.id = ${u}.school_id) AS school_org_paid`
const verifiedOf = (r) => verifiedKind({
  role: r.role, orgPaid: Boolean(r.org_paid), schoolPlan: r.school_plan, schoolPaid: Boolean(r.school_paid), schoolOrgPaid: Boolean(r.school_org_paid),
  verifiedPartner: Boolean(r.verified_partner_at),
})

// GET /api/school/organizers/me — the caller's own profile, for Settings.
router.get('/me', limiter, requireDb, requireAuth(...EDITOR_ROLES), async (req, res) => {
  try {
    const { rows } = await query(`SELECT u.name, ${PROFILE_COLS.split(', ').map((c) => `u.${c}`).join(', ')}, ${VERIFIED_COLS('u')} FROM users u WHERE u.id = $1`, [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ profile: { ...profileOut(rows[0]), name: rows[0].name, verified: verifiedOf(rows[0]) } })
  } catch (error) {
    console.error('organizer profile read failed:', error)
    return res.status(500).json({ error: 'Could not load your organizer profile.' })
  }
})

// PUT /api/school/organizers/me { about, website, causes, mission?, contactPrefs? }
// — replaces the first three; mission and contactPrefs only when sent, so an
// older app saving its three fields doesn't blank them.
router.put('/me', limiter, requireDb, requireAuth(...EDITOR_ROLES), async (req, res) => {
  const body = req.body || {}
  const aboutRaw = body.about ?? ''
  if (typeof aboutRaw !== 'string') return res.status(400).json({ error: 'About must be text.' })
  const about = aboutRaw.trim()
  if (about.length > MAX_ABOUT) return res.status(400).json({ error: `About must be at most ${MAX_ABOUT} characters.` })
  if (isObjectionable(about)) return res.status(400).json({ error: OBJECTIONABLE_MESSAGE, objectionable: true })
  const website = cleanWebsite(body.website)
  if (website === undefined) return res.status(400).json({ error: 'Website must be a full https:// address, like https://example.org.' })
  const list = body.causes ?? []
  if (!Array.isArray(list) || !list.every((c) => typeof c === 'string' && TASK_CATEGORIES.includes(c))) {
    return res.status(400).json({ error: 'Pick causes from the list.' })
  }
  // Stored in the list's own order, so it reads the same everywhere.
  const causes = TASK_CATEGORIES.filter((c) => list.includes(c))
  const hasMission = body.mission !== undefined
  const mission = hasMission ? cleanMission(body.mission) : null
  if (mission === undefined) return res.status(400).json({ error: 'Mission must be one short line, at most 200 characters.' })
  if (mission && isObjectionable(mission)) return res.status(400).json({ error: OBJECTIONABLE_MESSAGE, objectionable: true })
  const hasPrefs = body.contactPrefs !== undefined
  const prefs = hasPrefs ? cleanContactPrefs(body.contactPrefs) : []
  if (prefs === undefined) return res.status(400).json({ error: 'Pick contact options from the list.' })
  try {
    const { rows } = await query(
      `UPDATE users SET organizer_about = $1, organizer_website = $2, organizer_causes = $3,
              organizer_mission = CASE WHEN $5::bool THEN $6 ELSE organizer_mission END,
              organizer_contact_prefs = CASE WHEN $7::bool THEN $8::text[] ELSE organizer_contact_prefs END
        WHERE id = $4
       RETURNING ${PROFILE_COLS}`,
      [about || null, website, causes.length ? causes : null, req.auth.sub, hasMission, mission, hasPrefs, prefs.length ? prefs : null],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ profile: profileOut(rows[0]) })
  } catch (error) {
    console.error('organizer profile save failed:', error)
    return res.status(500).json({ error: 'Could not save your organizer profile.' })
  }
})

// PUT /api/school/organizers/me/logo { image: data URL } — a JPEG, PNG or WebP
// whose bytes match its type, at most MAX_LOGO_BYTES (the app shrinks it to
// 400 px first). A new random id each time, so old cached copies drop out.
router.put('/me/logo', limiter, requireDb, requireAuth(...EDITOR_ROLES), async (req, res) => {
  const img = parseImage(req.body?.image)
  if (!img || img.buf.length > MAX_LOGO_BYTES) return res.status(400).json({ error: 'Use a JPEG, PNG or WebP picture under 200 KB.' })
  const logoId = `lg_${randomBytes(12).toString('hex')}`
  try {
    const { rows } = await query(
      'UPDATE users SET organizer_logo = $1, organizer_logo_type = $2, organizer_logo_id = $3 WHERE id = $4 RETURNING organizer_logo_id',
      [img.buf, img.type, logoId, req.auth.sub],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ logoId: rows[0].organizer_logo_id })
  } catch (error) {
    console.error('organizer logo save failed:', error)
    return res.status(500).json({ error: 'Could not save your logo.' })
  }
})

// DELETE /api/school/organizers/me/logo
router.delete('/me/logo', limiter, requireDb, requireAuth(...EDITOR_ROLES), async (req, res) => {
  try {
    await query('UPDATE users SET organizer_logo = NULL, organizer_logo_type = NULL, organizer_logo_id = NULL WHERE id = $1', [req.auth.sub])
    return res.json({ ok: true })
  } catch (error) {
    console.error('organizer logo delete failed:', error)
    return res.status(500).json({ error: 'Could not remove your logo.' })
  }
})

// GET /api/school/organizers/logo/:logoId — the picture, for signed-in
// people (the app fetches it as a blob). The same hiding rules as the page:
// nothing for a suspended organizer or across a block.
router.get('/logo/:logoId', limiter, requireDb, requireAuth(), async (req, res) => {
  const logoId = String(req.params.logoId || '')
  if (!/^lg_[0-9a-f]{24}$/.test(logoId)) return res.status(404).json(NOT_FOUND)
  try {
    const { rows } = await query(
      `SELECT u.organizer_logo, u.organizer_logo_type FROM users u
        WHERE u.organizer_logo_id = $1
          AND (u.id = $2 OR (u.posting_suspended_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM user_blocks b
                             WHERE (b.blocker_id = $2 AND b.blocked_id = u.id)
                                OR (b.blocker_id = u.id AND b.blocked_id = $2))))`,
      [logoId, req.auth.sub],
    )
    const row = rows[0]
    if (!row?.organizer_logo || !['image/jpeg', 'image/png', 'image/webp'].includes(row.organizer_logo_type)) return res.status(404).json(NOT_FOUND)
    res.set('Content-Type', row.organizer_logo_type)
    res.set('Cache-Control', 'private, max-age=86400')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(row.organizer_logo)
  } catch (error) {
    console.error('organizer logo read failed:', error)
    return res.status(500).json({ error: 'Could not load the logo.' })
  }
})

// GET /api/school/organizers/:id — the public (signed-in) organizer page.
router.get('/:id', limiter, requireDb, requireAuth(), async (req, res) => {
  const id = String(req.params.id || '')
  if (!id || id.length > 100) return res.status(404).json(NOT_FOUND)
  const viewer = req.auth.sub
  try {
    // Someone who has posted at least one task, not suspended, and no block
    // either way between them and the viewer.
    const { rows } = await query(
      `SELECT u.id, u.name, ${PROFILE_COLS.split(', ').map((c) => `u.${c}`).join(', ')}, ${VERIFIED_COLS('u')}
         FROM users u
        WHERE u.id = $1
          AND u.posting_suspended_at IS NULL
          AND EXISTS (SELECT 1 FROM public_tasks t WHERE t.created_by = u.id)
          AND NOT EXISTS (SELECT 1 FROM user_blocks b
                           WHERE (b.blocker_id = $2 AND b.blocked_id = u.id)
                              OR (b.blocker_id = u.id AND b.blocked_id = $2))`,
      [id, viewer],
    )
    if (rows.length === 0) return res.status(404).json(NOT_FOUND)
    const org = rows[0]

    const [tasks, stats, follow, extras] = await Promise.all([
      // Same exclusions as GET /public-tasks: open, not past (one day of
      // slack for time zones). Suspension and blocks were checked above.
      query(
        `SELECT t.id, t.title, t.location, to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.category,
                t.slots_total, t.is_online,
                ${SPOTS_USED_SQL('t.id')} AS slots_filled
           FROM public_tasks t
          WHERE t.created_by = $1 AND t.status = 'open' AND t.date >= CURRENT_DATE - 1
          ORDER BY t.date ASC, t.created_at DESC
          LIMIT $2`,
        [id, MAX_TASKS],
      ),
      // Rating: the same average Opportunities shows, only from 3 ratings.
      // Hours: approved logs linked to any of their tasks, as one total.
      query(
        `SELECT (SELECT COUNT(*)::int FROM task_ratings r JOIN public_tasks rt ON rt.id = r.task_id
                  WHERE rt.created_by = $1) AS rating_count,
                (SELECT ROUND(AVG(r.stars)::numeric, 1)::float8 FROM task_ratings r JOIN public_tasks rt ON rt.id = r.task_id
                  WHERE rt.created_by = $1) AS rating_avg,
                (SELECT COALESCE(SUM(l.hours), 0)::float8 FROM logs l JOIN public_tasks lt ON lt.id = l.task_id
                  WHERE lt.created_by = $1 AND l.verification_status = 'approved') AS hours_given`,
        [id],
      ),
      query('SELECT 1 FROM organizer_follows WHERE user_id = $1 AND organizer_id = $2', [viewer, id]),
      // Goal bar, support links and sponsors (#1840), each only when its
      // switch is on for this Task Maker.
      extrasFor(id).catch((error) => { console.error('organizer extras failed:', error.message); return null }),
    ])
    const s = stats.rows[0]
    const enough = s.rating_count >= 3
    return res.json({
      organizer: {
        id: org.id,
        name: org.name,
        ...profileOut(org),
        verified: verifiedOf(org),
        rating: enough ? { average: s.rating_avg, count: s.rating_count } : null,
        hoursGiven: Math.round(Number(s.hours_given) * 10) / 10,
        isMe: org.id === viewer,
        iFollow: follow.rows.length > 0,
        extras,
      },
      tasks: tasks.rows,
    })
  } catch (error) {
    console.error('organizer profile failed:', error)
    return res.status(500).json({ error: 'Could not load this organizer.' })
  }
})

export default router
