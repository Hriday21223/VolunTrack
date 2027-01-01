import express from 'express'
import rateLimit from '../limiter.js'
import validator from 'validator'
import { query, hasDatabase } from '../db.js'
import { requireAuth, hashPassword, endSessions, mfaRequiredForRole, forgetSessionState } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { generateNumericCode } from '../ids.js'
import { sendEmail, emailFooterHtml, hasEmail, forLog } from '../email.js'
import { escapeHtml } from '../html.js'
import { et } from '../emailStrings.js'
import { accountSummary, listNotes, addNote, deleteNote } from '../adminUserInfo.js'
import { adminAccess, canSeeStudentData, withoutStudentData } from '../adminPermissions.js'
import { noteRecent } from '../adminRecent.js'
import { recordAudit, AUDIT } from '../audit.js'
import { csvCell } from '../../src/lib/csv.js'
import { historyFor } from '../accountHistory.js'
import { requireOwnerOk } from '../approvals.js'
import { emailsTo } from '../emailLog.js'
import { sendReactivatePin, reactivateWithPin } from '../inactiveAccounts.js'
import { sendPictureResetPin, checkPictureResetPin } from '../pictureKeyReset.js'
import { loadMergeUser, mergeProblem, mergePreview, mergeAccounts, undoMerge, mergesFor } from '../accountMerge.js'

// "Hi Ann," in the account's own language (#1851).
const hiName = (row) => (row.name ? et(row.language, 'Hi {name},', { name: escapeHtml(row.name) }) : et(row.language, 'Hi there,'))

// Admin → Users → Find a user (#1150). Look one person up by name or email
// and help with their account: email a reset code, turn off two-step sign-in,
// change the email, pause it (#1152). Any admin with the Users area can do all
// of it (the owner's choice); the person is always emailed about each change,
// and every request lands in the admin activity log (adminActivity.js). Admin
// accounts are left alone here: the Admin team card manages them.
const router = express.Router()

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const actionLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many account changes. Please try again later.' } })

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

export const RESET_CODE_MINUTES = 60
const SEARCH_LIMIT = 20

function siteUrl() {
  return (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
}

// LIKE treats % and _ as wildcards; a search for "a_b" means those letters.
export function likePattern(text) {
  return `%${String(text).replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

// What someone typed as their account ID, made to match how it's stored:
// "vt usr 4f2k9a", "USR-4F2K9A" and "4F2K9A" all find VT-USR-4F2K9A.
export function accountCodeFrom(text) {
  const t = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const tail = t.replace(/^VT/, '').replace(/^USR/, '')
  return /^[A-Z0-9]{6}$/.test(tail) ? `VT-USR-${tail}` : ''
}

async function loadTarget(req, res) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [String(req.params.id || '')])
  const row = rows[0]
  if (!row) { res.status(404).json({ error: 'No account with that ID.' }); return null }
  if (row.role === 'admin') { res.status(403).json({ error: 'Admin accounts are managed in the Admin team card.' }); return null }
  return row
}

// GET /api/admin/users?q= — up to 20 accounts whose name or email contains q.
router.get('/', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (q.length < 2) return res.json({ users: [] })
  if (q.length > 100) return res.status(400).json({ error: 'That search is too long.' })
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.role, u.created_at, u.paused_at, u.inactive_at, u.account_code, s.name AS school_name, o.name AS org_name
         FROM users u
         LEFT JOIN schools s ON s.id = u.school_id
         LEFT JOIN organizations o ON o.id = u.organization_id
        WHERE u.email ILIKE $1 OR u.name ILIKE $1 OR u.account_code ILIKE $1 OR u.account_code = $3
        ORDER BY (u.account_code = $3 OR LOWER(u.email) = LOWER($2)) DESC, u.created_at DESC
        LIMIT ${SEARCH_LIMIT}`,
      [likePattern(q), q, accountCodeFrom(q)],
    )
    return res.json({
      users: rows.map((r) => ({
        id: r.id, name: r.name, email: r.email, role: r.role, createdAt: r.created_at, accountCode: r.account_code || null,
        place: r.school_name || r.org_name || null,
        paused: !!r.paused_at,
        inactive: !!r.inactive_at,
      })),
    })
  } catch (error) {
    console.error('admin user search failed:', error)
    return res.status(500).json({ error: 'Could not search accounts.' })
  }
})

// GET /api/admin/users/export — every account (admins left out) as a CSV
// (#1160), for a spreadsheet. Formula-safe cells; audited, since it's
// everyone's name and email. Declared before /:id so "export" isn't an id.
export const USERS_CSV_HEADER = ['Account ID', 'Name', 'Email', 'Account type', 'School', 'Organization', 'Grade', 'Joined', 'Last active', 'Sign-up from', 'Paused', 'Test account']
const ROLE_NAMES = { student: 'Student', volunteer: 'Volunteer Task Maker', parent: 'Parent', school: 'School admin', school_staff: 'School co-admin', org: 'Organization' }
export function usersCsv(rows) {
  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '')
  const lines = [USERS_CSV_HEADER, ...rows.map((r) => [
    r.account_code || '', r.name || '', r.email || '', ROLE_NAMES[r.role] || r.role, r.school_name || '', r.org_name || '', r.grade || '',
    day(r.created_at), day(r.last_seen), r.signup_platform || '', r.paused_at ? 'Yes' : '', /@test\.com$/i.test(r.email || '') ? 'Yes' : '',
  ])]
  return '\uFEFF' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n')
}
router.get('/export', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.account_code, u.name, u.email, u.role, u.grade, u.created_at, u.signup_platform, u.paused_at,
              s.name AS school_name, o.name AS org_name,
              (SELECT MAX(last_seen) FROM known_devices d WHERE d.user_id = u.id) AS last_seen
         FROM users u
         LEFT JOIN schools s ON s.id = u.school_id
         LEFT JOIN organizations o ON o.id = u.organization_id
        WHERE u.role <> 'admin'
        ORDER BY u.created_at DESC`,
    )
    recordAudit(req, { action: AUDIT.USERS_EXPORTED, meta: { rows: rows.length } })
    res.set('Content-Type', 'text/csv; charset=utf-8')
    res.set('Content-Disposition', `attachment; filename="voluntrack-users-${new Date().toISOString().slice(0, 10)}.csv"`)
    res.set('Cache-Control', 'no-store')
    return res.send(usersCsv(rows))
  } catch (error) {
    console.error('admin users export failed:', error.message)
    return res.status(500).json({ error: 'Could not export the accounts.' })
  }
})

// GET /api/admin/users/lists/:list[?format=csv] (#1162): ready-made lists of
// accounts that may need an admin. Declared before /:id.
const LISTS = {
  paused: {
    title: 'Paused accounts',
    kind: 'users',
    sql: `SELECT u.id, u.name, u.email, u.role, u.account_code, u.created_at, COALESCE(s.name, o.name) AS place,
                 u.paused_at AS since, u.paused_reason AS why
            FROM users u LEFT JOIN schools s ON s.id = u.school_id LEFT JOIN organizations o ON o.id = u.organization_id
           WHERE u.paused_at IS NOT NULL ORDER BY u.paused_at DESC LIMIT 500`,
  },
  consent: {
    title: 'Under 13, waiting for a parent',
    kind: 'users',
    sql: `SELECT u.id, u.name, u.email, u.role, u.account_code, u.created_at, COALESCE(s.name, o.name) AS place,
                 COALESCE(u.parent_consent_sent_at, u.parent_consent_requested_at, u.created_at) AS since,
                 'Parent asked: ' || COALESCE(u.parent_consent_email, 'no email') AS why
            FROM users u LEFT JOIN schools s ON s.id = u.school_id LEFT JOIN organizations o ON o.id = u.organization_id
           WHERE u.parental_consent_status = 'pending' ORDER BY u.created_at DESC LIMIT 500`,
  },
  locked: {
    title: 'Locked out of two-step sign-in',
    kind: 'users',
    sql: `SELECT u.id, u.name, u.email, u.role, u.account_code, u.created_at, COALESCE(s.name, o.name) AS place,
                 u.totp_locked_until AS since, 'Too many wrong codes; unlocks by itself' AS why
            FROM users u LEFT JOIN schools s ON s.id = u.school_id LEFT JOIN organizations o ON o.id = u.organization_id
           WHERE u.totp_locked_until > now() ORDER BY u.totp_locked_until DESC LIMIT 500`,
  },
  inactive: {
    title: 'Inactive accounts (18 months without signing in)',
    kind: 'users',
    sql: `SELECT u.id, u.name, u.email, u.role, u.account_code, u.created_at, COALESCE(s.name, o.name) AS place,
                 u.inactive_at AS since, 'Last used ' || to_char(u.last_active_at, 'Mon DD, YYYY') AS why
            FROM users u LEFT JOIN schools s ON s.id = u.school_id LEFT JOIN organizations o ON o.id = u.organization_id
           WHERE u.inactive_at IS NOT NULL ORDER BY u.inactive_at DESC LIMIT 500`,
  },
  'going-inactive': {
    title: 'Warned: going inactive soon',
    kind: 'users',
    sql: `SELECT u.id, u.name, u.email, u.role, u.account_code, u.created_at, COALESCE(s.name, o.name) AS place,
                 u.inactive_deadline AS since, 'Goes inactive ' || to_char(u.inactive_deadline, 'Mon DD, YYYY') AS why
            FROM users u LEFT JOIN schools s ON s.id = u.school_id LEFT JOIN organizations o ON o.id = u.organization_id
           WHERE u.inactive_at IS NULL AND u.inactive_warning_stage IS NOT NULL ORDER BY u.inactive_deadline LIMIT 500`,
  },
  'quiet-schools': {
    title: 'Schools with no students yet',
    kind: 'schools',
    sql: `SELECT sc.id, sc.name, sc.contact_email AS email, sc.account_code, sc.created_at, sc.plan, sc.payment_status
            FROM schools sc
           WHERE sc.created_at < now() - interval '3 days'
             AND NOT EXISTS (SELECT 1 FROM users u WHERE u.school_id = sc.id AND u.role = 'student')
           ORDER BY sc.created_at DESC LIMIT 500`,
  },
}
export const LIST_NAMES = Object.keys(LISTS)

router.get('/lists', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const counts = await Promise.all(LIST_NAMES.map((k) => query(`SELECT COUNT(*)::int AS n FROM (${LISTS[k].sql}) x`)))
    return res.json({ lists: LIST_NAMES.map((k, i) => ({ id: k, title: LISTS[k].title, count: counts[i].rows[0].n })) })
  } catch (error) {
    console.error('admin user lists failed:', error.message)
    return res.status(500).json({ error: 'Could not load the lists.' })
  }
})

router.get('/lists/:list', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const list = LISTS[String(req.params.list)]
  if (!list || !Object.hasOwn(LISTS, req.params.list)) return res.status(404).json({ error: 'No such list.' })
  try {
    const { rows } = await query(list.sql)
    const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '')
    if (req.query.format === 'csv') {
      const lines = list.kind === 'schools'
        ? [['School', 'Account ID', 'Contact email', 'Plan', 'Payment', 'Signed up'], ...rows.map((r) => [r.name, r.account_code || '', r.email || '', r.plan || '', r.payment_status || '', day(r.created_at)])]
        : [['Name', 'Account ID', 'Email', 'Account type', 'School or organization', 'Since', 'Note'], ...rows.map((r) => [r.name, r.account_code || '', r.email, ROLE_NAMES[r.role] || r.role, r.place || '', day(r.since), r.why || ''])]
      recordAudit(req, { action: AUDIT.USERS_EXPORTED, meta: { list: req.params.list, rows: rows.length } })
      res.set('Content-Type', 'text/csv; charset=utf-8')
      res.set('Content-Disposition', `attachment; filename="voluntrack-${req.params.list}-${day(new Date())}.csv"`)
      res.set('Cache-Control', 'no-store')
      return res.send('\uFEFF' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n'))
    }
    return res.json({
      title: list.title,
      kind: list.kind,
      rows: rows.map((r) => (list.kind === 'schools'
        ? { id: r.id, name: r.name, email: r.email, accountCode: r.account_code, createdAt: r.created_at, plan: r.plan, paymentStatus: r.payment_status }
        : { id: r.id, name: r.name, email: r.email, role: r.role, accountCode: r.account_code, place: r.place, since: r.since, why: r.why })),
    })
  } catch (error) {
    console.error('admin user list failed:', error.message)
    return res.status(500).json({ error: 'Could not load that list.' })
  }
})

// GET /api/admin/users/:id/history (#1162): the account's timeline and the
// emails we tried to send to its address in the last 30 days.
router.get('/:id/history', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows: [u] } = await query('SELECT email FROM users WHERE id = $1', [String(req.params.id)])
    if (!u) return res.status(404).json({ error: 'No account with that ID.' })
    const [history, emails] = await Promise.all([historyFor(req.params.id), emailsTo(u.email)])
    return res.json({ ...history, emails, emailEvents: Boolean(process.env.BREVO_WEBHOOK_SECRET) })
  } catch (error) {
    console.error('admin user history failed:', error.message)
    return res.status(500).json({ error: 'Could not load their history.' })
  }
})

// GET /api/admin/users/:id — one account, with what an admin needs to help.
router.get('/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const user = await accountSummary(req.params.id)
    if (!user) return res.status(404).json({ error: 'No account with that ID.' })
    const { isMain } = await adminAccess(req.auth.sub)
    // Recently viewed (#1237), on the server.
    noteRecent(req.auth.sub, { kind: 'person', id: user.id, title: user.name || user.email, detail: user.email, to: `/admin/people?user=${encodeURIComponent(user.id)}` })
    // A support agent without Student data (#1833) finds and helps the
    // account but sees none of a student's data or notes.
    if (!(await canSeeStudentData(req.auth.sub, user.id))) {
      return res.json({ user: withoutStudentData(user), notes: [], notesHidden: true, me: req.auth.sub, isMain })
    }
    if (user.role === 'student' && !isMain) {
      const { permissions } = await adminAccess(req.auth.sub)
      if (!permissions.includes('student_data')) recordAudit(req, { action: AUDIT.STUDENT_DATA_VIEWED, subjectUserId: user.id, meta: { path: '/admin/users/:id' } })
    }
    return res.json({ user, notes: await listNotes(user.id), me: req.auth.sub, isMain })
  } catch (error) {
    console.error('admin user read failed:', error)
    return res.status(500).json({ error: 'Could not open that account.' })
  }
})

// POST /api/admin/users/:id/notes { body } — a note only admins see (#1158).
router.post('/:id/notes', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query('SELECT id FROM users WHERE id = $1', [String(req.params.id || '')])
    if (!rows[0]) return res.status(404).json({ error: 'No account with that ID.' })
    const out = await addNote(rows[0].id, req.auth.sub, req.body?.body)
    if (out.error) return res.status(400).json({ error: out.error })
    return res.status(201).json({ ok: true, notes: await listNotes(rows[0].id) })
  } catch (error) {
    console.error('admin note add failed:', error)
    return res.status(500).json({ error: 'Could not save the note.' })
  }
})

// DELETE /api/admin/users/:id/notes/:noteId — its writer or the main admin.
router.delete('/:id/notes/:noteId', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { isMain } = await adminAccess(req.auth.sub)
    const ok = await deleteNote(String(req.params.id), req.params.noteId, req.auth.sub, isMain)
    if (!ok) return res.status(404).json({ error: 'You can delete only your own notes.' })
    return res.json({ ok: true, notes: await listNotes(String(req.params.id)) })
  } catch (error) {
    console.error('admin note delete failed:', error)
    return res.status(500).json({ error: 'Could not delete the note.' })
  }
})

// POST /api/admin/users/:id/reset-password — email them a one-time code for
// the Reset password page. Their password keeps working until they use it.
router.post('/:id/reset-password', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    if (row.auth_provider === 'sso') {
      return res.status(400).json({ error: "This account signs in through their school, so it has no VolunTrack password. Their school resets it." })
    }
    const devLog = !hasEmail() && process.env.NODE_ENV !== 'production'
    if (!hasEmail() && !devLog) return res.status(503).json({ error: 'Email is not set up, so the code cannot be sent.' })
    const code = generateNumericCode(6)
    await query(
      `UPDATE users SET reset_code_hash = $1, reset_code_expires_at = now() + make_interval(mins => $2), reset_code_attempts = 0
        WHERE id = $3`,
      [await hashPassword(code), RESET_CODE_MINUTES, row.id],
    )
    // @test.com is a real domain someone else owns: never mail it.
    if (devLog || String(row.email).toLowerCase().endsWith('@test.com')) {
      if (process.env.NODE_ENV !== 'production') console.log(`[dev] admin reset code for ${forLog(row.email)}: ${code}`)
      return res.json({ ok: true, sentTo: row.email, notEmailed: true })
    }
    const link = `${siteUrl()}/reset-password`
    const sent = await sendEmail({
      to: row.email,
      priority: 'high',
      subject: et(row.language, 'Reset your VolunTrack password'),
      html: `<p>${hiName(row)}</p>
<p>${et(row.language, 'The VolunTrack team sent you this so you can choose a new password. Your code is:')}</p>
<p style="font-size:28px;font-weight:600;letter-spacing:0.2em;">${code}</p>
<p>${et(row.language, 'Open {link}, enter your email, this code and a new password. The code works once and expires in {minutes} minutes.', { link: `<a href="${link}">${link}</a>`, minutes: RESET_CODE_MINUTES })}</p>
<p>${et(row.language, 'If you didn’t ask us for help, you can ignore this email. Your password stays the same.')}</p>
${emailFooterHtml(row.language)}`,
    })
    if (!sent.sent) return res.status(502).json({ error: 'The email could not be sent. Try again in a minute.' })
    return res.json({ ok: true, sentTo: row.email })
  } catch (error) {
    console.error('admin reset password failed:', error)
    return res.status(500).json({ error: 'Could not send the reset code.' })
  }
})

// POST /api/admin/users/:id/two-step-off — for someone who lost the phone
// their sign-in codes come from. Removes every second step and signs them out
// everywhere. Roles that must use two-step get 7 days to set it up again.
router.post('/:id/two-step-off', actionLimiter, requireDb, requireAuth('admin'), requireOwnerOk('user.two-step-off'), async (req, res) => {
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    const rearm = mfaRequiredForRole(row.role) && row.auth_provider !== 'sso'
    await query('DELETE FROM passkeys WHERE user_id = $1', [row.id])
    await query('DELETE FROM email_otp_codes WHERE user_id = $1', [row.id]).catch(() => {})
    await query(
      `UPDATE users
          SET totp_enabled = false, totp_secret = NULL, totp_last_step = NULL, backup_codes = NULL,
              email_otp_enabled = false, totp_failed_attempts = 0, totp_locked_until = NULL,
              mfa_required_at = CASE WHEN $2 THEN now() + interval '7 days' ELSE NULL END
        WHERE id = $1`,
      [row.id, rearm],
    )
    await endSessions(row.id)
    if (!String(row.email).toLowerCase().endsWith('@test.com')) sendEmail({
      to: row.email,
      priority: 'high',
      subject: et(row.language, 'Two-step sign-in was turned off on your VolunTrack account'),
      html: `<p>${hiName(row)}</p>
<p>${et(row.language, 'The VolunTrack team turned off two-step sign-in on your account, as you asked. Your authenticator app, email codes, passkeys and backup codes no longer work, and you were signed out everywhere. Sign in with your password.')}</p>
<p>${rearm ? et(row.language, 'Your account needs two-step sign-in, so please set it up again within 7 days under Settings → Security.') : et(row.language, 'We recommend turning it back on under Settings → Security.')}</p>
<p>${et(row.language, 'If you didn’t ask for this, contact us right away: {link}', { link: `<a href="${siteUrl()}/contact">${siteUrl()}/contact</a>` })}</p>
${emailFooterHtml(row.language)}`,
    }).catch((error) => console.error('two-step off notice failed:', error))
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin two-step off failed:', error)
    return res.status(500).json({ error: 'Could not turn off two-step sign-in.' })
  }
})

// PUT /api/admin/users/:id/email { email } — for someone who can't get into
// their old inbox. Both addresses are told, and they're signed out.
router.put('/:id/email', actionLimiter, requireDb, requireAuth('admin'), requireOwnerOk('user.email'), async (req, res) => {
  const raw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  if (!raw || raw.length > 254 || !validator.isEmail(raw)) return res.status(400).json({ error: 'Enter a valid email address.' })
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    if (row.auth_provider === 'sso') {
      return res.status(400).json({ error: "This account's email comes from their school's sign-in. Their school changes it." })
    }
    if (raw === String(row.email).toLowerCase()) return res.status(400).json({ error: 'That is already their email address.' })
    try {
      await query('UPDATE users SET email = $1 WHERE id = $2', [raw, row.id])
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Another account already uses that email.' })
      throw error
    }
    await query('DELETE FROM email_change_codes WHERE user_id = $1', [row.id]).catch(() => {})
    await endSessions(row.id)
    const contact = `${siteUrl()}/contact`
    const contactLink = `<a href="${contact}">${contact}</a>`
    const mailable = (a) => !String(a).toLowerCase().endsWith('@test.com')
    if (mailable(row.email)) sendEmail({
      to: row.email,
      subject: et(row.language, 'Your VolunTrack email address was changed'),
      html: `<p>${hiName(row)}</p>
<p>${et(row.language, 'The VolunTrack team changed the email address on your account to {email}, as you asked. From now on, sign in and get emails there.', { email: `<strong>${escapeHtml(raw)}</strong>` })}</p>
<p>${et(row.language, 'If you didn’t ask for this, contact us right away: {link}', { link: contactLink })}</p>
${emailFooterHtml(row.language)}`,
    }).catch((error) => console.error('admin email change notice (old) failed:', error))
    if (mailable(raw)) sendEmail({
      to: raw,
      subject: et(row.language, 'This is now your VolunTrack email'),
      html: `<p>${hiName(row)}</p>
<p>${et(row.language, 'The VolunTrack team moved your account to this email address. Sign in at {link} with this address and your password.', { link: `<a href="${siteUrl()}/login">${siteUrl()}/login</a>` })}</p>
<p>${et(row.language, 'If this isn’t your account, contact us: {link}', { link: contactLink })}</p>
${emailFooterHtml(row.language)}`,
    }).catch((error) => console.error('admin email change notice (new) failed:', error))
    return res.json({ ok: true, email: raw })
  } catch (error) {
    console.error('admin email change failed:', error)
    return res.status(500).json({ error: 'Could not change the email.' })
  }
})

// Merging a duplicate account into this one (#1229, server/accountMerge.js).
// :id is the account to keep; `from` (email, account ID or id) is the
// duplicate, which is paused afterwards. Undo puts every moved row back.
const mergePair = async (req) => {
  const into = await loadMergeUser(req.params.id)
  const from = await loadMergeUser(req.body?.from)
  return { into, from, problem: mergeProblem(from, into) }
}

// POST /api/admin/users/:id/merge/preview { from } → what would move.
router.post('/:id/merge/preview', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { into, from, problem } = await mergePair(req)
    if (problem) return res.status(400).json({ error: problem })
    const preview = await mergePreview(from)
    return res.json({
      from: { id: from.id, name: from.name, email: from.email, accountCode: from.account_code || null },
      into: { id: into.id, name: into.name, email: into.email, accountCode: into.account_code || null },
      ...preview,
      takesSchool: !into.school_id && !!from.school_id,
    })
  } catch (error) {
    console.error('merge preview failed:', error)
    return res.status(500).json({ error: 'Could not check those accounts.' })
  }
})

// POST /api/admin/users/:id/merge { from }
router.post('/:id/merge', actionLimiter, requireDb, requireAuth('admin'), requireOwnerOk('user.merge'), async (req, res) => {
  try {
    const { into, from, problem } = await mergePair(req)
    if (problem) return res.status(400).json({ error: problem })
    const result = await mergeAccounts(from, into, req.auth.sub)
    if (result.error) return res.status(409).json({ error: result.error })
    forgetSessionState(from.id)
    await endSessions(from.id)
    recordAudit(req, { action: AUDIT.ACCOUNT_MERGED, subjectUserId: into.id, objectType: 'account_merge', objectId: result.id, meta: { from: from.id, moved: result.moved, skipped: result.skipped } })
    return res.json({ ok: true, mergeId: result.id, moved: result.moved, skipped: result.skipped })
  } catch (error) {
    console.error('merge failed:', error)
    return res.status(500).json({ error: 'Could not merge those accounts. Nothing was changed.' })
  }
})

// GET /api/admin/users/:id/merges → merges this account was part of.
router.get('/:id/merges', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    return res.json({ merges: await mergesFor(String(req.params.id)) })
  } catch (error) {
    console.error('list merges failed:', error)
    return res.status(500).json({ error: 'Could not load merges.' })
  }
})

// POST /api/admin/users/merges/:mergeId/undo
router.post('/merges/:mergeId/undo', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const r = await undoMerge(String(req.params.mergeId), req.auth.sub)
    if (r.error) return res.status(r.status).json({ error: r.error })
    forgetSessionState(r.fromUserId)
    recordAudit(req, { action: AUDIT.ACCOUNT_MERGE_UNDONE, subjectUserId: r.intoUserId, objectType: 'account_merge', objectId: String(req.params.mergeId), meta: { from: r.fromUserId, back: r.back } })
    return res.json({ ok: true, back: r.back })
  } catch (error) {
    console.error('undo merge failed:', error)
    return res.status(500).json({ error: 'Could not undo the merge. Nothing was changed.' })
  }
})

// POST /api/admin/users/:id/pause { reason } — stop an account signing in
// without deleting anything: every session ends and new sign-ins are refused
// (auth.js). The reason is for admins only; they're emailed that it's paused.
router.post('/:id/pause', actionLimiter, requireDb, requireAuth('admin'), requireOwnerOk('user.pause'), async (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : ''
  if (!reason) return res.status(400).json({ error: 'Write why you’re pausing it, so other admins know.' })
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    if (row.paused_at) return res.status(409).json({ error: 'This account is already paused.' })
    await query('UPDATE users SET paused_at = now(), paused_reason = $2, paused_by = $3 WHERE id = $1', [row.id, reason, req.auth.sub])
    forgetSessionState(row.id)
    await endSessions(row.id)
    if (!String(row.email).toLowerCase().endsWith('@test.com')) sendEmail({
      to: row.email,
      subject: et(row.language, 'Your VolunTrack account is paused'),
      html: `<p>${row.name ? et(row.language, 'Hi {name},', { name: escapeHtml(row.name) }) : et(row.language, 'Hello,')}</p>
<p>${et(row.language, 'The VolunTrack team paused your account, so it can’t sign in for now. Nothing in it was deleted.')}</p>
<p>${et(row.language, 'If you think this is a mistake, contact us: {link}', { link: `<a href="${siteUrl()}/contact">${siteUrl()}/contact</a>` })}</p>
${emailFooterHtml(row.language)}`,
    }).catch((error) => console.error('pause notice failed:', error))
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin pause failed:', error)
    return res.status(500).json({ error: 'Could not pause the account.' })
  }
})

// POST /api/admin/users/:id/unpause — let them sign in again.
router.post('/:id/unpause', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    if (!row.paused_at) return res.status(409).json({ error: 'This account isn’t paused.' })
    await query('UPDATE users SET paused_at = NULL, paused_reason = NULL, paused_by = NULL WHERE id = $1', [row.id])
    forgetSessionState(row.id)
    if (!String(row.email).toLowerCase().endsWith('@test.com')) sendEmail({
      to: row.email,
      subject: et(row.language, 'Your VolunTrack account is back on'),
      html: `<p>${row.name ? et(row.language, 'Hi {name},', { name: escapeHtml(row.name) }) : et(row.language, 'Hello,')}</p>
<p>${et(row.language, 'Your VolunTrack account isn’t paused anymore. You can sign in again: {link}', { link: `<a href="${siteUrl()}/login">${siteUrl()}/login</a>` })}</p>
${emailFooterHtml(row.language)}`,
    }).catch((error) => console.error('unpause notice failed:', error))
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin unpause failed:', error)
    return res.status(500).json({ error: 'Could not un-pause the account.' })
  }
})

// POST /api/admin/users/:id/reactivate/send-pin, then /reactivate { pin }
// (#1170, #1172): make an inactive account active again after the person
// contacted us. We email them a PIN, they read it out, we type it in. They're
// emailed when it's done.
router.post('/:id/reactivate/send-pin', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    const r = await sendReactivatePin(row.id, null)
    return r.ok ? res.json(r) : res.status(r.status).json({ error: r.error })
  } catch (error) {
    console.error('admin reactivate pin failed:', error)
    return res.status(500).json({ error: 'Could not send the PIN.' })
  }
})

router.post('/:id/reactivate', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    const r = await reactivateWithPin(row.id, req.body?.pin, req.body?.studentIdNumber)
    return r.ok ? res.json(r) : res.status(r.status).json({ error: r.error })
  } catch (error) {
    console.error('admin reactivate failed:', error)
    return res.status(500).json({ error: 'Could not make the account active.' })
  }
})

// POST /api/admin/users/:id/picture-key/send-pin, then /picture-key/check-pin
// { pin }: they contacted us because their picture key is lost. We email them
// a PIN, they read it out, and when it matches they're emailed a one-time
// link to pick a new one (with their password). Audited.
router.post('/:id/picture-key/send-pin', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    const r = await sendPictureResetPin(row.id)
    return r.ok ? res.json(r) : res.status(r.status).json({ error: r.error })
  } catch (error) {
    console.error('admin picture key pin failed:', error)
    return res.status(500).json({ error: 'Could not send the PIN.' })
  }
})

router.post('/:id/picture-key/check-pin', actionLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const row = await loadTarget(req, res)
    if (!row) return
    const r = await checkPictureResetPin(row.id, req.body?.pin)
    if (r.ok) recordAudit(req, { action: AUDIT.ADMIN_PICTURE_KEY_RESET, subjectUserId: row.id })
    return r.ok ? res.json(r) : res.status(r.status).json({ error: r.error })
  } catch (error) {
    console.error('admin picture key check failed:', error)
    return res.status(500).json({ error: 'Could not check the PIN.' })
  }
})

export default router
