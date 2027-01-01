import express from 'express'
import { disconnectCalendar } from '../googleCalendar.js'
import { isMainAdminEmail } from '../mainAdmin.js'
import rateLimit from '../limiter.js'
import validator from 'validator'
import { createHash } from 'crypto'
import { query, hasDatabase } from '../db.js'
import { uid, generateToken } from '../ids.js'
import { requireAuth, hashPassword, endSessions } from '../auth.js'
import { isWeakPassword } from '../validate.js'
import { recordAudit, AUDIT } from '../audit.js'
import { sendEmail, emailFooterHtml } from '../email.js'
import { et, emailLang } from '../emailStrings.js'
import { languageForUser } from '../adminEmailLang.js'
import { emailAccountId } from '../accountIdEmail.js'
import { escapeHtml } from '../html.js'
import { activityLabel } from '../adminActivity.js'
import { AREAS, AREA_IDS, TAB_AREA, EVERY_ADMIN_TABS, MAIN_ADMIN_TABS, PRESETS, MAX_TEMP_DAYS, cleanPermissions, adminAccess, forgetAdminAccess, emailMainAdmin, isCheckedIn, CHECKIN_FREE_TABS, adminRoleLabel } from '../adminPermissions.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { accountCodeFrom } from './adminUsers.js'
import { readGrantHours, MAX_GRANT_HOURS } from '../../src/lib/limitedAccess.js'

// Admin team (#909). The main admin is the account at ADMIN_EMAIL (seeded on
// boot). Only it can invite more admins, remove them and read the activity
// log. An invited admin sets their own password from a one-time link
// (hashed, 7 days) and must turn on two-step sign-in at their first sign-in
// (mfa_required_at = now). Removing one makes the account a plain Task Maker
// and signs it out everywhere; what it did stays in the log.
const router = express.Router()

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const inviteLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Please try again later.' } })

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const mainEmail = () => String(process.env.ADMIN_EMAIL || '').trim().toLowerCase()
const hashToken = (t) => createHash('sha256').update(`voluntrack-admin-invite:${t}`).digest('hex')
const INVITE_DAYS = 7
const MAX_ADMINS = 10

// The caller must be the main admin. Checked against the database email, not
// the token's, so an old token can't outlive an email change.
export async function requireMainAdmin(req, res, next) {
  try {
    const { rows } = await query('SELECT email FROM users WHERE id = $1 AND role = $2', [req.auth.sub, 'admin'])
    const email = String(rows[0]?.email || '').toLowerCase()
    if (!isMainAdminEmail(email)) return res.status(403).json({ error: 'Only the main admin can do this.' })
    // The test owner (#1702) can look at the owner's pages but not change
    // the real team, pay, time off or settings.
    if (req.auth?.testBy && req.method !== 'GET') return res.status(403).json({ error: 'The test owner account can look but not change this. Use your own admin account.' })
    next()
  } catch (error) {
    console.error('main admin check failed:', error)
    return res.status(500).json({ error: 'Could not check your account.' })
  }
}

function siteUrl() {
  return (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
}

// GET /api/admin/team — the admins, pending invites, and whether the caller is
// the main admin (the card shows only then).
router.get('/', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows: me } = await query('SELECT email FROM users WHERE id = $1', [req.auth.sub])
    const isMain = isMainAdminEmail(me[0]?.email)
    if (!isMain) return res.json({ isMain: false })
    const { rows: admins } = await query(
      `SELECT u.id, u.name, u.email, u.created_at, u.admin_permissions,
              (u.totp_enabled OR EXISTS (SELECT 1 FROM passkeys p WHERE p.user_id = u.id)) AS two_step,
              (u.unlock_pin_hash IS NOT NULL) AS has_pin
         FROM users u WHERE u.role = 'admin' ORDER BY u.created_at`,
    )
    await query('DELETE FROM admin_temp_access WHERE expires_at <= now()').catch(() => {})
    const { rows: temp } = await query('SELECT admin_id, area, expires_at FROM admin_temp_access ORDER BY expires_at')
    const { rows: invites } = await query(
      `SELECT id, name, email, expires_at, created_at FROM admin_invites
        WHERE accepted_at IS NULL AND expires_at > now() ORDER BY created_at DESC`,
    )
    return res.json({
      isMain: true,
      admins: admins.map((a) => {
        const main = isMainAdminEmail(a.email)
        const all = main || a.admin_permissions == null
        return {
          id: a.id, name: a.name, email: a.email, twoStep: a.two_step, hasPin: a.has_pin, main, since: a.created_at,
          permissions: all ? AREA_IDS : cleanPermissions(a.admin_permissions),
          temporary: all ? [] : temp.filter((t) => t.admin_id === a.id && AREA_IDS.includes(t.area)).map((t) => ({ area: t.area, expiresAt: t.expires_at })),
        }
      }),
      areas: AREAS,
      presets: PRESETS,
      maxTempDays: MAX_TEMP_DAYS,
      invites: invites.map((i) => ({ id: i.id, name: i.name, email: i.email, expiresAt: i.expires_at })),
    })
  } catch (error) {
    console.error('admin team list failed:', error)
    return res.status(500).json({ error: 'Could not load the admin team.' })
  }
})

// POST /api/admin/team/invite { name, email }
router.post('/invite', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 100)
  // What they may use (#911); at least one area.
  const permissions = cleanPermissions(req.body?.permissions)
  if (!permissions || permissions.length === 0) return res.status(400).json({ error: 'Tick at least one part of the admin panel they can use.' })
  const email = String(req.body?.email || '').trim().toLowerCase()
  if (!name) return res.status(400).json({ error: 'Add their name.' })
  if (!validator.isEmail(email) || email.length > 254) return res.status(400).json({ error: 'Add a valid email.' })
  try {
    const { rows: taken } = await query('SELECT 1 FROM users WHERE LOWER(email) = $1', [email])
    if (taken.length) return res.status(409).json({ error: 'That email already has a VolunTrack account. Use a different email for their admin account.' })
    const { rows: count } = await query(`SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin'`)
    if (count[0].n >= MAX_ADMINS) return res.status(409).json({ error: `At most ${MAX_ADMINS} admins.` })
    // One open invite per email: a new one replaces the old.
    await query('DELETE FROM admin_invites WHERE LOWER(email) = $1 AND accepted_at IS NULL', [email])
    const token = generateToken()
    const id = uid('ainv')
    await query(
      `INSERT INTO admin_invites (id, email, name, token_hash, invited_by, expires_at, permissions)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6), $7)`,
      [id, email, name, hashToken(token), req.auth.sub, INVITE_DAYS, permissions],
    )
    const link = `${siteUrl()}/admin-invite?token=${token}`
    let emailSent = false
    if (!email.endsWith('@test.com')) {
      // They have no account yet: the language picked on the invite form,
      // else the inviting admin's own.
      const lang = req.body?.language ? emailLang(req.body.language) : await languageForUser(req.auth.sub)
      const r = await sendEmail({
        to: email,
        priority: 'high',
        subject: et(lang, 'You’ve been added to the VolunTrack admin team'),
        html: `<p>${et(lang, 'Hi {name},', { name: escapeHtml(name.split(' ')[0]) })}</p>
<p>${et(lang, 'You’ve been invited to help run VolunTrack as an admin. Open this link to choose your password. It works once and expires in {n} days.', { n: INVITE_DAYS })}</p>
<p><a href="${link}">${et(lang, 'Set up my admin account')}</a></p>
<p>${et(lang, 'The first time you sign in, you’ll set up two-step sign-in with an authenticator app. Admins can see every school’s account, so please keep your login to yourself.')}</p>${emailFooterHtml(lang)}`,
      }).catch(() => ({ sent: false }))
      emailSent = Boolean(r?.sent)
    }
    recordAudit(req, { action: AUDIT.ADMIN_INVITED, objectType: 'admin_invite', objectId: id })
    // The link is returned too, so the main admin can pass it on if email fails.
    return res.status(201).json({ id, emailSent, link })
  } catch (error) {
    console.error('admin invite failed:', error)
    return res.status(500).json({ error: 'Could not send the invite.' })
  }
})

router.delete('/invite/:id', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  try {
    await query('DELETE FROM admin_invites WHERE id = $1 AND accepted_at IS NULL', [req.params.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin invite cancel failed:', error)
    return res.status(500).json({ error: 'Could not cancel the invite.' })
  }
})

// Unlock PIN (#1089): when someone forgets theirs, the main admin can remove
// it so they can set a new one in Settings. GET finds an account by email
// (only whether it has a PIN, never the PIN); DELETE clears it, emails the
// person, and is written to the audit log.
router.get('/unlock-pin', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  const email = String(req.query.email || '').trim().toLowerCase()
  if (!validator.isEmail(email)) return res.status(400).json({ error: 'Type a valid email.' })
  try {
    const { rows } = await query('SELECT id, name, email, role, (unlock_pin_hash IS NOT NULL) AS has_pin FROM users WHERE LOWER(email) = $1', [email])
    const u = rows[0]
    if (!u) return res.status(404).json({ error: 'No account uses that email.' })
    return res.json({ id: u.id, name: u.name, email: u.email, role: u.role, hasPin: u.has_pin })
  } catch (error) {
    console.error('unlock pin lookup failed:', error)
    return res.status(500).json({ error: 'Could not look up that account.' })
  }
})

router.delete('/unlock-pin/:userId', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  try {
    const { rows } = await query(
      'UPDATE users SET unlock_pin_hash = NULL WHERE id = $1 AND unlock_pin_hash IS NOT NULL RETURNING id, name, email, language',
      [req.params.userId],
    )
    const u = rows[0]
    if (!u) return res.status(404).json({ error: 'That account has no unlock PIN.' })
    recordAudit(req, { action: AUDIT.UNLOCK_PIN_REMOVED, subjectUserId: u.id })
    if (u.id !== req.auth.sub && u.email && !String(u.email).toLowerCase().endsWith('@test.com')) {
      const lang = emailLang(u.language)
      const first = String(u.name || '').split(' ')[0]
      sendEmail({
        to: u.email,
        subject: et(lang, 'Your VolunTrack unlock PIN was removed'),
        html: `<p>${first ? et(lang, 'Hi {name},', { name: escapeHtml(first) }) : et(lang, 'Hi there,')}</p>
<p>${et(lang, 'A VolunTrack admin removed the unlock PIN on your account, usually because it was forgotten. Your password still works. To set a new PIN, open {settings} and find {pin}.', { settings: `<a href="${siteUrl()}/settings">${et(lang, 'Settings')}</a>`, pin: `<strong>${et(lang, 'Unlock PIN')}</strong>` })}</p>
<p>${et(lang, 'If you didn’t ask for this, reply to this email.')}</p>${emailFooterHtml(lang)}`,
      }).catch(() => {})
    }
    return res.json({ ok: true })
  } catch (error) {
    console.error('unlock pin remove failed:', error)
    return res.status(500).json({ error: 'Could not remove the PIN.' })
  }
})

// DELETE /api/admin/team/:userId — remove an admin (never the main one).
router.delete('/:userId', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  try {
    const { rows } = await query(`SELECT id, email FROM users WHERE id = $1 AND role = 'admin'`, [req.params.userId])
    const target = rows[0]
    if (!target) return res.status(404).json({ error: 'That admin was not found.' })
    if (isMainAdminEmail(target.email)) return res.status(400).json({ error: 'The main admin can’t be removed here.' })
    await query(`UPDATE users SET role = 'volunteer', test_login_pin_hash = NULL WHERE id = $1`, [target.id])
    disconnectCalendar(target.id).catch((e) => console.error('calendar disconnect failed:', e.message))
    await endSessions(target.id)
    forgetAdminAccess(target.id)
    recordAudit(req, { action: AUDIT.ADMIN_REMOVED, subjectUserId: target.id })
    emailMainAdmin((lang) => ({
      subject: et(lang, '{email} was removed from the admin team', { email: target.email }),
      html: `<p>${et(lang, '{email} is no longer an admin and was signed out everywhere. Their past actions stay in What admins did.', { email: `<strong>${escapeHtml(target.email)}</strong>` })}</p>`,
    }))
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin remove failed:', error)
    return res.status(500).json({ error: 'Could not remove the admin.' })
  }
})

// GET /api/admin/team/me — what the signed-in admin may use, so the panel shows
// only those tabs. The server still checks every request (adminPermissionGuard).
router.get('/me', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { isMain, permissions, temporary = [] } = await adminAccess(req.auth.sub)
    // Team chat (#1116) and the help desk (#1128) are for every admin, whatever their areas.
    // Co-admins check in before using the panel (#1696).
    const checkedIn = isMain ? true : await isCheckedIn(req.auth.sub)
    // `role` and `areas` feed the Your access page (#1788).
    return res.json({ isMain, permissions, temporary, role: adminRoleLabel({ isMain, permissions: isMain ? null : (permissions.length === AREA_IDS.length ? null : permissions.filter((a) => !temporary.some((t) => t.area === a))) }), areas: AREAS, needsCheckIn: !isMain, checkedIn, checkInFreeTabs: CHECKIN_FREE_TABS, tabs: [...Object.keys(TAB_AREA).filter((t) => permissions.includes(TAB_AREA[t])), ...EVERY_ADMIN_TABS, ...(isMain ? MAIN_ADMIN_TABS : [])] })
  } catch (error) {
    console.error('admin me failed:', error)
    return res.status(500).json({ error: 'Could not load your access.' })
  }
})

// PUT /api/admin/team/:userId/permissions { permissions: [...] } — main admin only.
router.put('/:userId/permissions', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  const permissions = cleanPermissions(req.body?.permissions)
  if (!permissions) return res.status(400).json({ error: 'Send a list of areas.' })
  try {
    const { rows } = await query(`SELECT id, email FROM users WHERE id = $1 AND role = 'admin'`, [req.params.userId])
    const target = rows[0]
    if (!target) return res.status(404).json({ error: 'That admin was not found.' })
    if (isMainAdminEmail(target.email)) return res.status(400).json({ error: 'The main admin can always use everything.' })
    await query('UPDATE users SET admin_permissions = $2 WHERE id = $1', [target.id, permissions])
    // An area now theirs for good no longer needs its end date.
    await query('DELETE FROM admin_temp_access WHERE admin_id = $1 AND area = ANY($2)', [target.id, permissions])
    forgetAdminAccess(target.id)
    recordAudit(req, { action: AUDIT.ADMIN_PERMISSIONS_CHANGED, subjectUserId: target.id, meta: { permissions } })
    return res.json({ ok: true, permissions })
  } catch (error) {
    console.error('admin permissions failed:', error)
    return res.status(500).json({ error: 'Could not save the access.' })
  }
})

// Access that expires (#1235). POST /api/admin/team/:userId/temp-access
// { area, days } lends one area for 1–30 days (a new one replaces the old
// end date); DELETE /:userId/temp-access/:area takes it back now.
router.post('/:userId/temp-access', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  const area = String(req.body?.area || '')
  const days = Number(req.body?.days)
  if (!AREA_IDS.includes(area)) return res.status(400).json({ error: 'Pick a part of the admin panel.' })
  if (!Number.isInteger(days) || days < 1 || days > MAX_TEMP_DAYS) return res.status(400).json({ error: `Pick between 1 and ${MAX_TEMP_DAYS} days.` })
  try {
    const { rows } = await query(`SELECT id, email, admin_permissions FROM users WHERE id = $1 AND role = 'admin'`, [req.params.userId])
    const target = rows[0]
    if (!target) return res.status(404).json({ error: 'That admin was not found.' })
    if (isMainAdminEmail(target.email) || target.admin_permissions == null) return res.status(400).json({ error: 'They can already use everything.' })
    if (cleanPermissions(target.admin_permissions).includes(area)) return res.status(400).json({ error: 'They already have that part for good. Untick it first to lend it for a while instead.' })
    const { rows: [t] } = await query(
      `INSERT INTO admin_temp_access (admin_id, area, expires_at, granted_by)
       VALUES ($1, $2, now() + make_interval(days => $3), $4)
       ON CONFLICT (admin_id, area) DO UPDATE SET expires_at = EXCLUDED.expires_at, granted_by = EXCLUDED.granted_by, created_at = now()
       RETURNING expires_at`,
      [target.id, area, days, req.auth.sub],
    )
    forgetAdminAccess(target.id)
    recordAudit(req, { action: AUDIT.ADMIN_PERMISSIONS_CHANGED, subjectUserId: target.id, meta: { lent: area, days } })
    return res.status(201).json({ area, expiresAt: t.expires_at })
  } catch (error) {
    console.error('admin temp access failed:', error)
    return res.status(500).json({ error: 'Could not save the access.' })
  }
})

router.delete('/:userId/temp-access/:area', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM admin_temp_access WHERE admin_id = $1 AND area = $2', [req.params.userId, String(req.params.area)])
    if (!rowCount) return res.status(404).json({ error: 'That access had already ended.' })
    forgetAdminAccess(req.params.userId)
    recordAudit(req, { action: AUDIT.ADMIN_PERMISSIONS_CHANGED, subjectUserId: req.params.userId, meta: { ended: String(req.params.area) } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin temp access end failed:', error)
    return res.status(500).json({ error: 'Could not end the access.' })
  }
})

// One student's data, lent to a co-admin for a few hours (#1833): support
// agents have no Student data area, so seeing one student's hours, notes or
// history needs the main admin to lend that student, with a reason, for
// 1–MAX_GRANT_HOURS hours. Lending, ending and every use are audited.
function grantShape(r) {
  return { id: r.id, studentId: r.student_id, studentName: r.student_name || null, studentEmail: r.student_email || null, reason: r.reason, expiresAt: r.expires_at, createdAt: r.created_at }
}
const GRANT_SELECT = `SELECT g.id, g.student_id, g.reason, g.expires_at, g.created_at, u.name AS student_name, u.email AS student_email
  FROM admin_student_grants g LEFT JOIN users u ON u.id = g.student_id`

router.get('/me/student-grants', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(`${GRANT_SELECT} WHERE g.admin_id = $1 AND g.expires_at > now() ORDER BY g.expires_at`, [req.auth.sub])
    return res.json({ grants: rows.map(grantShape) })
  } catch (error) {
    console.error('my student grants failed:', error)
    return res.status(500).json({ error: 'Could not load your access.' })
  }
})

router.get('/:userId/student-grants', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  try {
    const { rows } = await query(`${GRANT_SELECT} WHERE g.admin_id = $1 AND g.expires_at > now() ORDER BY g.expires_at`, [req.params.userId])
    return res.json({ grants: rows.map(grantShape), maxHours: MAX_GRANT_HOURS })
  } catch (error) {
    console.error('student grants read failed:', error)
    return res.status(500).json({ error: 'Could not load the access.' })
  }
})

router.post('/:userId/student-grants', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  const who = String(req.body?.student || '').trim().slice(0, 254)
  const hours = readGrantHours(req.body?.hours)
  const reason = String(req.body?.reason || '').trim()
  if (!who) return res.status(400).json({ error: 'Type the student’s account ID or email.' })
  if (!hours) return res.status(400).json({ error: `Pick between 1 and ${MAX_GRANT_HOURS} hours.` })
  if (!reason || reason.length > 300) return res.status(400).json({ error: 'Say why they need it (up to 300 characters).' })
  try {
    const { rows: [target] } = await query(`SELECT id, email, admin_permissions FROM users WHERE id = $1 AND role = 'admin'`, [req.params.userId])
    if (!target) return res.status(404).json({ error: 'That admin was not found.' })
    if (isMainAdminEmail(target.email) || target.admin_permissions == null || cleanPermissions(target.admin_permissions).includes('student_data')) {
      return res.status(400).json({ error: 'They can already see student data.' })
    }
    const { rows: [st] } = await query(
      `SELECT id, name, email FROM users WHERE role = 'student' AND (id = $1 OR LOWER(email) = LOWER($1) OR account_code = $2) LIMIT 1`,
      [who, accountCodeFrom(who)],
    )
    if (!st) return res.status(404).json({ error: 'No student with that account ID or email.' })
    const { rows: [g] } = await query(
      `INSERT INTO admin_student_grants (id, admin_id, student_id, reason, expires_at, granted_by)
       VALUES ($1, $2, $3, $4, now() + make_interval(hours => $5), $6)
       RETURNING id, student_id, reason, expires_at, created_at`,
      [uid('sgr'), target.id, st.id, reason, hours, req.auth.sub],
    )
    recordAudit(req, { action: AUDIT.STUDENT_DATA_GRANTED, subjectUserId: st.id, objectType: 'admin', objectId: target.id, meta: { hours, reason, grant: g.id } })
    return res.status(201).json({ grant: grantShape({ ...g, student_name: st.name, student_email: st.email }) })
  } catch (error) {
    console.error('student grant failed:', error)
    return res.status(500).json({ error: 'Could not save the access.' })
  }
})

router.delete('/:userId/student-grants/:grantId', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE admin_student_grants SET expires_at = now() WHERE id = $1 AND admin_id = $2 AND expires_at > now() RETURNING student_id`,
      [req.params.grantId, req.params.userId],
    )
    if (!rows[0]) return res.status(404).json({ error: 'That access had already ended.' })
    recordAudit(req, { action: AUDIT.STUDENT_DATA_GRANT_ENDED, subjectUserId: rows[0].student_id, objectType: 'admin', objectId: req.params.userId, meta: { grant: req.params.grantId } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('student grant end failed:', error)
    return res.status(500).json({ error: 'Could not end the access.' })
  }
})

// GET /api/admin/team/activity?adminId=&limit= — what admins did, newest first.
router.get('/activity', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500)
  const adminId = req.query.adminId ? String(req.query.adminId) : null
  try {
    const { rows } = await query(
      `SELECT a.id, a.method, a.path, a.status, a.created_at, u.name, u.email
         FROM admin_activity a LEFT JOIN users u ON u.id = a.admin_id
        WHERE ($1::text IS NULL OR a.admin_id = $1)
        ORDER BY a.created_at DESC LIMIT $2`,
      [adminId, limit],
    )
    return res.json({
      activity: rows.map((r) => ({
        id: r.id, at: r.created_at, who: r.name || r.email || 'Removed account', email: r.email,
        label: activityLabel(r.method, r.path) || `${r.method} ${r.path}`, method: r.method, path: r.path,
        ok: r.status < 400, status: r.status,
      })),
    })
  } catch (error) {
    console.error('admin activity read failed:', error)
    return res.status(500).json({ error: 'Could not load the activity.' })
  }
})

// POST /api/admin/team/seen/:tab — the admin opened a tab. Does nothing but
// answer; the activity logger records the path, which names the tab.
const ADMIN_TAB_IDS = new Set([...Object.keys(TAB_AREA), ...EVERY_ADMIN_TABS, ...MAIN_ADMIN_TABS])
router.post('/seen/:tab', limiter, requireAuth('admin'), (req, res) => {
  if (!ADMIN_TAB_IDS.has(req.params.tab)) return res.status(400).json({ error: 'Unknown tab.' })
  return res.status(204).end()
})

// Public: the invited person's side. GET shows who invited them; POST sets
// the password and makes the admin account.
router.get('/invite/:token', inviteLimiter, requireDb, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT name, email FROM admin_invites WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()`,
      [hashToken(String(req.params.token))],
    )
    if (!rows[0]) return res.status(410).json({ error: 'This invite has expired or was already used. Ask for a new one.' })
    return res.json({ name: rows[0].name, email: rows[0].email })
  } catch (error) {
    console.error('admin invite open failed:', error)
    return res.status(500).json({ error: 'Could not open the invite.' })
  }
})

router.post('/invite/:token', inviteLimiter, requireDb, async (req, res) => {
  const password = String(req.body?.password || '')
  if (password.length < 12 || password.length > 128 || isWeakPassword(password) || /password|voluntrack|admin/i.test(password)) {
    return res.status(400).json({ error: 'Pick a password of at least 12 characters that isn’t a common one.' })
  }
  try {
    // Claimed in one UPDATE, so the link works once.
    const { rows } = await query(
      `UPDATE admin_invites SET accepted_at = now()
        WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()
        RETURNING id, name, email, permissions`,
      [hashToken(String(req.params.token))],
    )
    const invite = rows[0]
    if (!invite) return res.status(410).json({ error: 'This invite has expired or was already used. Ask for a new one.' })
    const { rows: taken } = await query('SELECT 1 FROM users WHERE LOWER(email) = $1', [invite.email])
    if (taken.length) return res.status(409).json({ error: 'That email already has a VolunTrack account.' })
    const id = uid('usr')
    // mfa_required_at = now(): the first sign-in goes straight to two-step setup.
    await query(
      `INSERT INTO users (id, role, name, email, password_hash, mfa_required_at, admin_permissions)
       VALUES ($1, 'admin', $2, $3, $4, now(), $5)`,
      // An invite from before permissions existed gets none, never all.
      [id, invite.name, invite.email, await hashPassword(password), cleanPermissions(invite.permissions) || []],
    )
    recordAudit({ auth: { sub: id, role: 'admin' }, headers: req.headers, ip: req.ip }, { action: AUDIT.ADMIN_ADDED, subjectUserId: id })
    emailAccountId(id) // #1502, not awaited
    const areas = (cleanPermissions(invite.permissions) || []).map((a) => AREAS[a]).join(', ')
    emailMainAdmin((lang) => ({
      subject: et(lang, '{name} joined the VolunTrack admin team', { name: invite.name }),
      html: `<p>${et(lang, '{name} ({email}) accepted your invite and is now an admin. They can use: {areas}.', { name: `<strong>${escapeHtml(invite.name)}</strong>`, email: escapeHtml(invite.email), areas: escapeHtml(areas || et(lang, 'nothing yet')) })}</p><p>${et(lang, 'They’ll set up two-step sign-in the first time they sign in. Change their access or remove them in Customers → Users → Admin team.')}</p>`,
    }))
    return res.json({ ok: true, email: invite.email })
  } catch (error) {
    console.error('admin invite accept failed:', error)
    return res.status(500).json({ error: 'Could not set up your account.' })
  }
})

export default router
