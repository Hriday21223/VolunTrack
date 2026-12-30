import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth, signTempToken, verifyParentHelpToken, hashPassword, endSessions } from '../auth.js'
import { hasPasskeys } from '../passkeys.js'
import { isWeakPassword, WEAK_PASSWORD_MESSAGE } from '../validate.js'
import { generateChildLinkCode, generateNumericCode, uid } from '../ids.js'
import { cleanUsername, usernameEmail, usernameOf, CHILD_EMAIL_DOMAIN } from '../childAccounts.js'
import { hasEmail } from '../email.js'
import { escapeHtml } from '../html.js'
import { friendlyWhen } from '../when.js'
import { runWeeklyDigest, previousWeekWindow, weekWindowFromStart } from '../digest.js'
import { checkCronKey } from '../cronAuth.js'
import { policiesForUsers } from '../policy.js'
import { goalHoursFor, isYoungGrade } from '../requirements.js'
import { recordAudit, AUDIT } from '../audit.js'
import { WAITLIST_POSITION_SQL, decideParentOk } from './school.js'
import { notify } from '../notifications.js'
import { cleanParentAlerts, readParentAlertsPatch } from '../parentAlertPrefs.js'
import { cleanPhone, saveEmergencyContact, deleteEmergencyContact, emergencyContactsFor } from '../emergencyContacts.js'
import { usersWithSchoolFeature } from '../eventExtras.js'
import bcrypt from '../bcrypt.js'
import { latestUsDate, checkSignupAge, turns13On } from '../ageRules.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// Separate, looser bucket for the digest routes so raising their cap doesn't
// also loosen brute-force protection on POST /link (child link-code guessing).
// The unsubscribe GET/POST can see bursts from many parents behind one school
// NAT, plus mail-client link prefetch.
const digestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// POST /api/parent/cheer/:logId (#514): a linked parent says "Proud of you"
// on one of their child's entries, and the child gets a bell notification.
// The same read rule as GET /api/logs/:userId applies — only entries logged
// after the parent linked — so a cheer can't confirm an entry exists that the
// parent isn't allowed to see. Once per parent per entry.
const cheerLimiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many cheers just now. Please try again later.' },
})

router.post('/cheer/:logId', cheerLimiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT l.id, l.user_id, l.activity, p.name AS parent_name
         FROM logs l
         JOIN parent_child_links k ON k.child_id = l.user_id AND k.parent_id = $2 AND l.created_at >= COALESCE(k.visible_from, k.created_at)
         JOIN users p ON p.id = $2
        WHERE l.id = $1`,
      [req.params.logId, req.auth.sub],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Entry not found.' })
    const log = rows[0]
    const { rowCount } = await query(
      'INSERT INTO log_cheers (log_id, parent_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [log.id, req.auth.sub],
    )
    if (rowCount > 0) {
      const who = String(log.parent_name || '').trim().split(/\s+/)[0] || 'Your parent'
      await notify(log.user_id, {
        kind: 'parent_cheer',
        title: `${who} is proud of you 🎉`,
        body: `For your hours: ${log.activity}.`,
        link: '/',
      })
    }
    return res.json({ ok: true, cheered: true })
  } catch (error) {
    console.error('cheer failed:', error)
    return res.status(500).json({ error: 'Could not send that.' })
  }
})

// A parent confirms a K–5 child's unconfirmed entry (#677) with their typed
// name. It's recorded beside the entry (parent_confirmed_*) for the school to
// see; it doesn't approve it, since a parent isn't a neutral witness. Only
// entries the parent may read (the cheer rule), so a 404 hides the rest.
router.post('/confirm/:logId', cheerLimiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ')
    if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Type your full name to confirm.' })
    const { rows } = await query(
      `SELECT l.id, l.user_id, l.activity, l.verification_status, l.parent_confirmed_at, c.grade
         FROM logs l
         JOIN parent_child_links k ON k.child_id = l.user_id AND k.parent_id = $2 AND l.created_at >= COALESCE(k.visible_from, k.created_at)
         JOIN users c ON c.id = l.user_id
        WHERE l.id = $1`,
      [req.params.logId, req.auth.sub],
    )
    const log = rows[0]
    if (!log) return res.status(404).json({ error: 'Entry not found.' })
    if (!isYoungGrade(log.grade)) return res.status(403).json({ error: 'Parents can confirm hours only for children in kindergarten to 5th grade.' })
    if (!['none', 'pending'].includes(log.verification_status)) return res.status(400).json({ error: 'This entry was already decided.' })
    const { rows: done } = await query(
      `UPDATE logs SET parent_confirmed_name = $2, parent_confirmed_at = now(), parent_confirmed_by = $3
        WHERE id = $1 AND parent_confirmed_at IS NULL RETURNING parent_confirmed_at`,
      [log.id, name, req.auth.sub],
    )
    if (done.length > 0) {
      await notify(log.user_id, { kind: 'parent_cheer', title: 'Your parent confirmed your hours', body: `For: ${log.activity}.`, link: '/' })
    }
    return res.json({ ok: true, parentConfirmedName: done.length > 0 ? name : undefined, parentConfirmedAt: done[0]?.parent_confirmed_at || log.parent_confirmed_at })
  } catch (error) {
    console.error('parent confirm failed:', error)
    return res.status(500).json({ error: 'Could not confirm that entry.' })
  }
})

// A student views their own link code (or null if never generated).
router.get('/child-link-code', limiter, requireDb, requireAuth('student'), async (req, res) => {
  try {
    const { rows } = await query('SELECT child_link_code FROM users WHERE id = $1', [req.auth.sub])
    return res.json({ childLinkCode: rows[0]?.child_link_code || null })
  } catch (error) {
    console.error('child-link-code fetch failed:', error)
    return res.status(500).json({ error: 'Could not fetch link code.' })
  }
})

// A student generates or regenerates their link code. Regenerating does not
// unlink parents who already linked with the old code. A code works once:
// POST /link clears it, so a code that leaks can't be used by someone else.
router.post('/child-link-code', limiter, requireDb, requireAuth('student'), async (req, res) => {
  for (let i = 0; i < 5; i++) {
    const code = generateChildLinkCode()
    try {
      await query('UPDATE users SET child_link_code = $1 WHERE id = $2', [code, req.auth.sub])
      return res.json({ childLinkCode: code })
    } catch (error) {
      if (error.code !== '23505') {
        console.error('child-link-code generate failed:', error)
        return res.status(500).json({ error: 'Could not generate a code.' })
      }
      // Unique collision — try again with a new code.
    }
  }
  return res.status(500).json({ error: 'Could not generate a code, try again.' })
})

// A parent links to a child using the child's code.
router.post('/link', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
    return res.status(400).json({ error: 'Invalid code format.' })
  }
  try {
    const { rows } = await query(
      `SELECT id, name, email, grade FROM users WHERE child_link_code = $1 AND role = 'student'`,
      [code],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'No student found with that code.' })

    await query(
      'INSERT INTO parent_child_links (parent_id, child_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.auth.sub, rows[0].id],
    )
    await query('UPDATE users SET child_link_code = NULL WHERE id = $1 AND child_link_code = $2', [rows[0].id, code])
    return res.json({ ok: true, child: { id: rows[0].id, name: rows[0].name, email: rows[0].email, grade: rows[0].grade } })
  } catch (error) {
    console.error('parent link failed:', error)
    return res.status(500).json({ error: 'Could not link to student.' })
  }
})

// The parents linked to a student, so the student can see who follows their
// hours and remove anyone they didn't mean to share with.
router.get('/my-parents', limiter, requireDb, requireAuth('student'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, l.created_at AS linked_at, (l.visible_from IS NOT NULL) AS history_shared
         FROM parent_child_links l JOIN users u ON u.id = l.parent_id
        WHERE l.child_id = $1
        ORDER BY l.created_at`,
      [req.auth.sub],
    )
    const locks = await Promise.all(rows.map((r) => under13Lock(req.auth.sub, r.id).catch(() => null)))
    return res.json({ parents: rows.map((r, i) => ({ id: r.id, name: r.name, email: r.email, linkedAt: r.linked_at, historyShared: Boolean(r.history_shared), lockedUntil: locks[i] })) })
  } catch (error) {
    console.error('my-parents fetch failed:', error)
    return res.status(500).json({ error: 'Could not load linked parents.' })
  }
})

// Share earlier hours (#905): PUT { share: true|false }. By default a parent
// sees only what is logged after linking (#298); the student can open their
// whole record to one linked parent, and close it again. Only the student
// decides, never the parent.
const SHARE_ALL_FROM = '1970-01-01T00:00:00Z'
router.put('/my-parents/:parentId/share-history', limiter, requireDb, requireAuth('student'), async (req, res) => {
  if (typeof req.body?.share !== 'boolean') return res.status(400).json({ error: 'Choose whether to share earlier hours.' })
  try {
    const { rowCount } = await query(
      'UPDATE parent_child_links SET visible_from = $3 WHERE parent_id = $1 AND child_id = $2',
      [req.params.parentId, req.auth.sub, req.body.share ? SHARE_ALL_FROM : null],
    )
    if (rowCount === 0) return res.status(404).json({ error: 'That parent is not linked to you.' })
    return res.json({ ok: true, historyShared: req.body.share })
  } catch (error) {
    console.error('share history failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// Leaving a family link (#833): a student removes a parent only with a
// one-time 6-digit code that parent made on their Family dashboard
// (POST /children/:childId/leave-pin). 15 minutes, 5 tries, spent on use.
// The parent can still unlink on their own (DELETE /children/:childId).
const LEAVE_PIN_MINUTES = 15
const LEAVE_PIN_MAX_ATTEMPTS = 5

router.post('/children/:childId/leave-pin', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    if (!(await isLinkedParent(req.auth.sub, req.params.childId))) return res.status(404).json({ error: 'Child not found.' })
    const lockedUntil = await under13Lock(req.params.childId, req.auth.sub)
    if (lockedUntil) return res.status(403).json({ error: lockedMessage(lockedUntil), lockedUntil })
    const pin = generateNumericCode(6)
    await query(
      `INSERT INTO family_leave_pins (parent_id, child_id, pin_hash, expires_at, attempts)
       VALUES ($1, $2, $3, now() + interval '${LEAVE_PIN_MINUTES} minutes', 0)
       ON CONFLICT (parent_id, child_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, expires_at = EXCLUDED.expires_at, attempts = 0`,
      [req.auth.sub, req.params.childId, await bcrypt.hash(pin, 10)],
    )
    return res.json({ pin, minutes: LEAVE_PIN_MINUTES })
  } catch (error) {
    console.error('leave pin failed:', error)
    return res.status(500).json({ error: 'Could not make a code.' })
  }
})

router.delete('/my-parents/:parentId', limiter, requireDb, requireAuth('student'), async (req, res) => {
  const pin = String(req.body?.pin || '').trim()
  if (!/^\d{6}$/.test(pin)) return res.status(400).json({ error: 'Enter the 6-digit code from your parent’s Family dashboard.', needsPin: true })
  try {
    const parentId = req.params.parentId
    const { rows } = await query('SELECT pin_hash, expires_at FROM family_leave_pins WHERE parent_id = $1 AND child_id = $2', [parentId, req.auth.sub])
    const row = rows[0]
    if (!row || new Date(row.expires_at) < new Date()) {
      return res.status(400).json({ error: 'That code expired or there isn’t one. Ask your parent to make a new code on their Family dashboard.', needsPin: true })
    }
    // Counted before checking, in one step, so a burst can't get extra tries.
    const { rows: counted } = await query(
      'UPDATE family_leave_pins SET attempts = attempts + 1 WHERE parent_id = $1 AND child_id = $2 AND attempts < $3 RETURNING attempts',
      [parentId, req.auth.sub, LEAVE_PIN_MAX_ATTEMPTS],
    )
    if (!counted[0]) return res.status(429).json({ error: 'Too many wrong codes. Ask your parent for a new one.', needsPin: true })
    if (!(await bcrypt.compare(pin, row.pin_hash))) {
      const left = LEAVE_PIN_MAX_ATTEMPTS - counted[0].attempts
      return res.status(401).json({ error: left > 0 ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask your parent for a new one.', needsPin: true })
    }
    const lockedUntil = await under13Lock(req.auth.sub, parentId)
    if (lockedUntil) return res.status(403).json({ error: lockedMessage(lockedUntil), lockedUntil })
    await query('DELETE FROM family_leave_pins WHERE parent_id = $1 AND child_id = $2', [parentId, req.auth.sub])
    const del = await query('DELETE FROM parent_child_links WHERE parent_id = $1 AND child_id = $2', [parentId, req.auth.sub])
    if (del.rowCount === 0) return res.status(404).json({ error: 'That parent is not linked to you.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('my-parents remove failed:', error)
    return res.status(500).json({ error: 'Could not remove the parent.' })
  }
})

// A parent's linked children.
router.get('/children', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.grade, u.avatar, g.hours AS weekly_goal, pcl.created_at AS linked_at, (pcl.visible_from IS NOT NULL) AS history_shared
       FROM parent_child_links pcl
       JOIN users u ON u.id = pcl.child_id
       LEFT JOIN family_weekly_goals g ON g.parent_id = pcl.parent_id AND g.child_id = u.id
       WHERE pcl.parent_id = $1
       ORDER BY u.name`,
      [req.auth.sub],
    )

    // u.avatar: the child's profile picture, a small JPEG data URL (#1663).
    // What each child's school asks of them. A parent's whole question is
    // whether their child is going to make it, which needs the target and the
    // deadline, not just a list of entries. Resolved per child because two
    // children can be at different schools — and per grade, since a school may
    // ask more of a senior than a freshman.
    // All children's policies, emergency contacts and link locks in a few
    // set-based queries, not a round of queries per child (#1821).
    const childIds = rows.map((r) => r.id)
    const [policies, contacts, locks, contactsOn] = await Promise.all([
      policiesForUsers(childIds).catch(() => new Map()),
      emergencyContactsFor(childIds).catch(() => new Map()),
      under13Locks(childIds, req.auth.sub).catch(() => new Map()),
      // Each child's school may switch emergency contacts off (#1839).
      usersWithSchoolFeature(childIds, 'emergency_contacts'),
    ])
    const children = rows.map(({ weekly_goal: weeklyGoal, linked_at: linkedAt, history_shared: historyShared, ...row }) => {
      // A parent sees only what was logged from this moment on (#298); the
      // dashboard says so, or a new link reads as "0 hours" (#901).
      const child = { ...row, username: usernameOf(row.email), weeklyGoal: weeklyGoal == null ? null : Number(weeklyGoal), linkedAt: linkedAt || null, historyShared: Boolean(historyShared) }
      // A child whose policy can't be read still shows their hours.
      const resolved = policies.get(child.id)
      if (!resolved) return { ...child, requirement: null }
      try {
        return {
          ...child,
          requirement: {
            schoolName: resolved.schoolName,
            goalHours: goalHoursFor(resolved.policy, resolved.grade),
            deadline: resolved.policy?.goals?.deadline || null,
            note: resolved.policy?.goals?.note || '',
          },
        }
      } catch {
        return { ...child, requirement: null }
      }
    })

    return res.json({ children: children.map((c) => ({ ...c, emergencyContact: contactsOn.has(c.id) ? contacts.get(c.id) || null : null, emergencyContactsOn: contactsOn.has(c.id), lockedUntil: locks.has(c.id) ? locks.get(c.id) : null })) })
  } catch (error) {
    console.error('parent children fetch failed:', error)
    return res.status(500).json({ error: 'Could not fetch children.' })
  }
})

// Weekly family goal (#788): PUT { hours } (0.5–40, quarter hours; null or 0
// removes it). Progress is worked out on each device from the child's own
// counted logs, so only the target is stored.
router.put('/children/:childId/weekly-goal', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  const raw = req.body?.hours
  // A number, or a numeric string; null removes the goal. Blank text, true
  // or [2] used to slip through Number() as 0 or a real value.
  const valid = raw === null || typeof raw === 'number' || (typeof raw === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(raw))
  const hours = raw === null ? 0 : valid ? Number(raw) : NaN
  if (!Number.isFinite(hours) || hours < 0 || hours > 40 || (hours > 0 && hours < 0.5) || Math.round(hours * 4) !== hours * 4) {
    return res.status(400).json({ error: 'Pick a weekly goal between 0.5 and 40 hours.' })
  }
  try {
    if (!(await isLinkedParent(req.auth.sub, req.params.childId))) return res.status(404).json({ error: 'Child not found.' })
    if (hours === 0) {
      await query('DELETE FROM family_weekly_goals WHERE parent_id = $1 AND child_id = $2', [req.auth.sub, req.params.childId])
      return res.json({ ok: true, weeklyGoal: null })
    }
    const { rows } = await query(
      `INSERT INTO family_weekly_goals (parent_id, child_id, hours) VALUES ($1, $2, $3)
       ON CONFLICT (parent_id, child_id) DO UPDATE SET hours = EXCLUDED.hours, updated_at = now()
       WHERE family_weekly_goals.hours <> EXCLUDED.hours
       RETURNING hours`,
      [req.auth.sub, req.params.childId, hours],
    )
    // Only when it actually changed, so saving the same number twice is quiet.
    if (rows[0]) {
      const { rows: me } = await query('SELECT name FROM users WHERE id = $1', [req.auth.sub])
      const first = String(me[0]?.name || '').split(/\s+/)[0] || 'Your parent'
      notify(req.params.childId, {
        kind: 'family_goal',
        title: `${first} set a weekly goal: ${hours} ${hours === 1 ? 'hour' : 'hours'}`,
        body: 'See how this week is going on your dashboard.',
        link: '/',
      })
    }
    return res.json({ ok: true, weeklyGoal: hours })
  } catch (error) {
    console.error('weekly goal save failed:', error)
    return res.status(500).json({ error: 'Could not save the weekly goal.' })
  }
})

// The student's weekly goal from a linked parent (the most recently set one).
router.get('/my-weekly-goal', limiter, requireDb, requireAuth('student'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT g.hours, u.name FROM family_weekly_goals g
         JOIN parent_child_links pcl ON pcl.parent_id = g.parent_id AND pcl.child_id = g.child_id
         JOIN users u ON u.id = g.parent_id
        WHERE g.child_id = $1 ORDER BY g.updated_at DESC LIMIT 1`,
      [req.auth.sub],
    )
    if (!rows[0]) return res.json({ weeklyGoal: null })
    return res.json({ weeklyGoal: { hours: Number(rows[0].hours), parentFirstName: String(rows[0].name || '').split(/\s+/)[0] || null } })
  } catch (error) {
    console.error('my weekly goal failed:', error)
    return res.status(500).json({ error: 'Could not load the weekly goal.' })
  }
})

// A child with no email (#1372): the parent makes the account. The child
// signs in with a username (stored as username@child.voluntrack.invalid,
// never emailed, see server/childAccounts.js), is linked to this parent and
// is approved from the start, since the parent made it. The date of birth is
// used only for the age rules, like at sign-up, and isn't stored.
const MAX_MADE_CHILDREN = 10
router.post('/children/create', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  const name = String(req.body?.name || '').trim()
  if (!name || name.length > 100 || !/^[\p{L}\s\-'’.]+$/u.test(name)) return res.status(400).json({ error: 'Enter your child’s name.' })
  const username = cleanUsername(req.body?.username)
  if (!username) return res.status(400).json({ error: 'Pick a username of 3 to 30 letters or numbers (dots, dashes and underscores are OK).' })
  const password = String(req.body?.password || '')
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  if (isWeakPassword(password)) return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  const age = checkSignupAge('student', req.body?.dateOfBirth)
  if (age.error) return res.status(400).json({ error: age.error === 'Enter your date of birth.' ? 'Enter your child’s date of birth.' : age.error })
  try {
    const { rows: made } = await query(
      `SELECT COUNT(*)::int AS n FROM parent_child_links l JOIN users u ON u.id = l.child_id
        WHERE l.parent_id = $1 AND u.email LIKE $2`,
      [req.auth.sub, `%@${CHILD_EMAIL_DOMAIN}`],
    )
    if (made[0].n >= MAX_MADE_CHILDREN) return res.status(400).json({ error: `You can make up to ${MAX_MADE_CHILDREN} accounts for children.` })
    // A student or parent may already use this name to sign in (#1619).
    const { rows: own } = await query('SELECT 1 FROM users WHERE username = $1 LIMIT 1', [username])
    if (own[0]) return res.status(409).json({ error: 'That username is taken. Try another one.' })
    const id = uid('usr')
    const under13 = age.under13
    let rows
    try {
      ({ rows } = await query(
        `INSERT INTO users (id, role, name, email, password_hash, under_13, turns_13_on, parental_consent_status, parental_consent_at)
         VALUES ($1, 'student', $2, $3, $4, $5, $6, $7, CASE WHEN $5 THEN now() ELSE NULL END)
         RETURNING id, name`,
        [id, name, usernameEmail(username), await hashPassword(password), under13, under13 ? turns13On(req.body.dateOfBirth) : null, under13 ? 'approved' : null],
      ))
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'That username is taken. Try another one.' })
      throw e
    }
    await query('INSERT INTO parent_child_links (parent_id, child_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.auth.sub, id])
    recordAudit(req, { action: AUDIT.PARENT_CHILD_CREATED, subjectUserId: id, objectType: 'user' })
    return res.status(201).json({ ok: true, child: { id, name: rows[0].name, username } })
  } catch (error) {
    console.error('parent create child failed:', error)
    return res.status(500).json({ error: 'Could not make the account.' })
  }
})

// Helping a locked-out child (#1370): a linked parent sets a new password
// for the child or removes the child's unlock PIN. The parent must have
// two-step sign-in on and pass it right then: /start hands a tempToken to the
// usual authenticator / passkey / emailed-code challenge, which answers a
// 5-minute stepUpToken (never a session) that the two actions need.
async function parentSecondSteps(parent) {
  const methods = []
  if (parent.totp_enabled) methods.push('totp')
  if (await hasPasskeys(parent.id)) methods.push('passkey')
  if (parent.email_otp_enabled && parent.password_hash && parent.auth_provider !== 'sso') methods.push('email')
  return methods
}
async function helpChild(req, res) {
  if (!(await isLinkedParent(req.auth.sub, req.params.childId))) {
    res.status(404).json({ error: 'Child not found.' })
    return null
  }
  const { rows } = await query(
    `SELECT id, name, role, auth_provider, password_hash IS NOT NULL AS has_password, unlock_pin_hash IS NOT NULL AS has_pin
       FROM users WHERE id = $1`,
    [req.params.childId],
  )
  if (!rows[0] || rows[0].role !== 'student') {
    res.status(404).json({ error: 'Child not found.' })
    return null
  }
  return rows[0]
}
function canSetPassword(child) {
  return child.auth_provider !== 'sso'
}

router.post('/children/:childId/help/start', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const child = await helpChild(req, res)
    if (!child) return
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    const parent = rows[0]
    if (!parent) return res.status(404).json({ error: 'Account not found.' })
    const methods = await parentSecondSteps(parent)
    if (!methods.length) {
      return res.status(403).json({
        error: 'Turn on two-step sign-in in Settings first. It keeps your child’s account safe if someone else gets into yours.',
        needsTwoStep: true,
      })
    }
    return res.json({
      methods,
      tempToken: signTempToken({ id: parent.id, role: parent.role, email: parent.email }, { forAction: 'parent-help' }),
      child: { hasUnlockPin: child.has_pin, canSetPassword: canSetPassword(child) },
    })
  } catch (error) {
    console.error('parent help start failed:', error)
    return res.status(500).json({ error: 'Could not start the check.' })
  }
})

router.post('/children/:childId/help/password', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  if (!verifyParentHelpToken(req.body?.stepUpToken, req.auth.sub)) {
    return res.status(401).json({ error: 'Your check ran out. Verify it’s you again.', stepUpExpired: true })
  }
  const password = String(req.body?.password || '')
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'New password must be at least 8 characters.' })
  if (isWeakPassword(password)) return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  try {
    const child = await helpChild(req, res)
    if (!child) return
    if (!canSetPassword(child)) {
      return res.status(400).json({ error: 'Your child signs in with their school account, so their school can help with the password.' })
    }
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(password), child.id])
    // Whoever had the old password may still be signed in somewhere.
    await endSessions(child.id)
    notify(child.id, {
      kind: 'parent_account_help',
      title: 'Your parent set a new password for you',
      body: 'Sign in with the new password they gave you. You can change it in Settings.',
      link: '/settings?section=security',
    })
    recordAudit(req, { action: AUDIT.PARENT_ACCOUNT_HELP, subjectUserId: child.id, objectType: 'user', meta: { change: 'password' } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('parent help password failed:', error)
    return res.status(500).json({ error: 'Could not set the new password.' })
  }
})

router.post('/children/:childId/help/remove-pin', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  if (!verifyParentHelpToken(req.body?.stepUpToken, req.auth.sub)) {
    return res.status(401).json({ error: 'Your check ran out. Verify it’s you again.', stepUpExpired: true })
  }
  try {
    const child = await helpChild(req, res)
    if (!child) return
    if (!child.has_pin) return res.status(400).json({ error: 'Your child has no unlock PIN.' })
    await query('UPDATE users SET unlock_pin_hash = NULL WHERE id = $1', [child.id])
    notify(child.id, {
      kind: 'parent_account_help',
      title: 'Your parent removed your unlock PIN',
      body: 'Unlock with your password now. You can set a new PIN in Settings.',
      link: '/settings?section=security',
    })
    recordAudit(req, { action: AUDIT.PARENT_ACCOUNT_HELP, subjectUserId: child.id, objectType: 'user', meta: { change: 'unlock_pin' } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('parent help remove pin failed:', error)
    return res.status(500).json({ error: 'Could not remove the PIN.' })
  }
})

// Emergency contact for events (#639): { name, phone }. Any linked parent can
// set or remove it; organizers see it only on the event's check-in list.
async function isLinkedParent(parentId, childId) {
  const { rows } = await query('SELECT 1 FROM parent_child_links WHERE parent_id = $1 AND child_id = $2', [parentId, childId])
  return rows.length > 0
}

// An under-13 child's parent link stays until they turn 13 (#1103), so the
// child is never left without the parent who approved the account. With
// another linked parent it may go. Returns the date it unlocks ('YYYY-MM-DD',
// or 'unknown' for an older under-13 account with no date), or null when it
// may be removed now.
async function under13Lock(childId, parentId) {
  const { rows } = await query(
    `SELECT u.under_13, to_char(u.turns_13_on, 'YYYY-MM-DD') AS turns13,
            (SELECT COUNT(*)::int FROM parent_child_links l WHERE l.child_id = u.id AND l.parent_id <> $2) AS others
       FROM users u WHERE u.id = $1`,
    [childId, parentId],
  )
  const r = rows[0]
  if (!r || r.under_13 !== true || r.others > 0) return null
  if (!r.turns13) return 'unknown'
  return r.turns13 > latestUsDate() ? r.turns13 : null
}
// under13Lock for several children of one parent in one query (#1821): a Map
// of child id → the same answer.
async function under13Locks(childIds, parentId) {
  const out = new Map()
  if (!childIds.length) return out
  const { rows } = await query(
    `SELECT u.id, u.under_13, to_char(u.turns_13_on, 'YYYY-MM-DD') AS turns13,
            (SELECT COUNT(*)::int FROM parent_child_links l WHERE l.child_id = u.id AND l.parent_id <> $2) AS others
       FROM users u WHERE u.id = ANY($1::text[])`,
    [childIds, parentId],
  )
  const today = latestUsDate()
  for (const r of rows) {
    if (r.under_13 !== true || r.others > 0) out.set(r.id, null)
    else if (!r.turns13) out.set(r.id, 'unknown')
    else out.set(r.id, r.turns13 > today ? r.turns13 : null)
  }
  return out
}

function lockedMessage(until) {
  return until === 'unknown'
    ? 'This link can’t be removed while the child is under 13. Contact us if you need help.'
    : `This link can’t be removed until the child turns 13, on ${until}.`
}

router.put('/children/:childId/emergency-contact', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    if (!(await isLinkedParent(req.auth.sub, req.params.childId))) return res.status(404).json({ error: 'That child isn’t linked to your account.' })
    if (!(await usersWithSchoolFeature([req.params.childId], 'emergency_contacts')).has(req.params.childId)) return res.status(403).json({ error: 'This feature is turned off.', featureOff: 'emergency_contacts' })
    const phone = cleanPhone(req.body?.phone)
    if (!phone) return res.status(400).json({ error: 'Enter a phone number, like (214) 555-0123.' })
    const name = String(req.body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 80) || null
    await saveEmergencyContact(req.params.childId, req.auth.sub, { name, phone })
    recordAudit(req, { action: AUDIT.EMERGENCY_CONTACT_CHANGED, subjectUserId: req.params.childId, objectType: 'emergency_contact', meta: { change: 'set' } })
    return res.json({ ok: true, emergencyContact: { name, phone } })
  } catch (error) {
    console.error('emergency contact save failed:', error)
    return res.status(500).json({ error: 'Could not save the emergency contact.' })
  }
})

router.delete('/children/:childId/emergency-contact', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    if (!(await isLinkedParent(req.auth.sub, req.params.childId))) return res.status(404).json({ error: 'That child isn’t linked to your account.' })
    await deleteEmergencyContact(req.params.childId)
    recordAudit(req, { action: AUDIT.EMERGENCY_CONTACT_CHANGED, subjectUserId: req.params.childId, objectType: 'emergency_contact', meta: { change: 'removed' } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('emergency contact delete failed:', error)
    return res.status(500).json({ error: 'Could not remove the emergency contact.' })
  }
})

// How many already-happened tasks a child's card shows under the upcoming ones.
const RECENT_TASKS = 3

// A linked child's volunteer task sign-ups: what's coming up, plus the last
// few that already happened. Access is the same as reading the child's logs
// (logReadScope in server/routes/logs.js): a parent_child_links row, with past
// tasks cut off at the moment of linking, since a link shares a child's
// activity "from that point onward". Upcoming ones are all shown — they
// haven't happened yet, and where a minor will be is what a parent is asking.
//
// Only what a parent needs to know where and when: no organizer phone or
// email, no important_info, and nothing about the other volunteers. Cancelled
// tasks and rejected sign-ups (by the organizer or by a parent) are left out —
// the child isn't going. One still waiting for a parent's OK is listed.
//
// "Upcoming" starts yesterday in UTC so a task later today in the US is never
// filed as past; the client re-splits on its own local date.
const CHILD_TASK_COLUMNS = `
  s.id AS signup_id, t.id AS task_id, t.title, to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.location,
  t.creator_name, s.status AS signup_status, s.checked_in_at, s.checked_out_at,
  ${WAITLIST_POSITION_SQL('t.id', 's.user_id')} AS waitlist_position`

router.get('/children/:childId/tasks', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  const { childId } = req.params
  try {
    const { rows: link } = await query(
      'SELECT created_at FROM parent_child_links WHERE parent_id = $1 AND child_id = $2',
      [req.auth.sub, childId],
    )
    if (link.length === 0) {
      recordAudit(req, {
        action: AUDIT.CHILD_TASKS_READ,
        outcome: 'denied',
        // Not subjectUserId: that is a foreign key, and a probed id may not
        // be anyone at all.
        objectType: 'task_signups',
        objectId: String(childId).slice(0, 64),
      })
      return res.status(403).json({ error: 'That student is not linked to you.' })
    }

    const { rows: upcoming } = await query(
      `SELECT ${CHILD_TASK_COLUMNS}
         FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
        WHERE s.user_id = $1 AND t.status <> 'cancelled' AND s.status NOT IN ('rejected', 'parent_declined')
          AND t.date >= CURRENT_DATE - 1
        ORDER BY t.date, t.time NULLS LAST, t.title
        LIMIT 50`,
      [childId],
    )
    const { rows: recent } = await query(
      `SELECT ${CHILD_TASK_COLUMNS}
         FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
        WHERE s.user_id = $1 AND t.status <> 'cancelled' AND s.status NOT IN ('rejected', 'parent_declined')
          AND t.date < CURRENT_DATE - 1 AND t.date >= $2::date
        ORDER BY t.date DESC, t.time DESC NULLS LAST
        LIMIT $3`,
      [childId, link[0].created_at, RECENT_TASKS],
    )

    const shape = (r) => ({
      signupId: r.signup_id,
      taskId: r.task_id,
      title: r.title,
      date: r.date,
      time: r.time || null,
      location: r.location,
      organizerName: r.creator_name || null,
      status: r.signup_status,
      waitlistPosition: r.waitlist_position == null ? null : Number(r.waitlist_position),
      checkedInAt: r.checked_in_at,
      checkedOutAt: r.checked_out_at,
    })

    recordAudit(req, {
      action: AUDIT.CHILD_TASKS_READ,
      subjectUserId: childId,
      objectType: 'task_signups',
      meta: { upcoming: upcoming.length, recent: recent.length },
    })
    return res.json({ upcoming: upcoming.map(shape), recent: recent.map(shape) })
  } catch (error) {
    console.error('parent child tasks fetch failed:', error)
    return res.status(500).json({ error: 'Could not fetch tasks.' })
  }
})

// --- A parent's OK for an under-13's task sign-up ---------------------------
//
// Sign-ups from a linked child still waiting for a parent ('parent_pending',
// see requestParentOk in school.js). Any linked parent may decide; the first
// decision wins. Upcoming ones only: a task whose day passed can't be joined.
router.get('/task-approvals', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT s.id AS signup_id, s.user_id AS child_id, c.name AS child_name, s.signed_up_at,
              t.id AS task_id, t.title, t.description, to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.location, t.creator_name,
              CASE WHEN s.waiver_at IS NOT NULL THEN t.waiver_text END AS waiver_text
         FROM public_task_signups s
         JOIN parent_child_links l ON l.child_id = s.user_id AND l.parent_id = $1
         JOIN users c ON c.id = s.user_id
         JOIN public_tasks t ON t.id = s.task_id
        WHERE s.status = 'parent_pending' AND t.status = 'open' AND t.date >= CURRENT_DATE - 1
        ORDER BY t.date, t.time NULLS LAST, s.signed_up_at
        LIMIT 50`,
      [req.auth.sub],
    )
    for (const childId of new Set(rows.map((r) => r.child_id))) {
      recordAudit(req, {
        action: AUDIT.CHILD_TASKS_READ,
        subjectUserId: childId,
        objectType: 'task_signups',
        meta: { awaitingParent: rows.filter((r) => r.child_id === childId).length },
      })
    }
    return res.json({
      approvals: rows.map((r) => ({
        signupId: r.signup_id,
        childId: r.child_id,
        childName: r.child_name,
        taskId: r.task_id,
        title: r.title,
        description: r.description || '',
        date: r.date,
        time: r.time || null,
        location: r.location,
        organizerName: r.creator_name || null,
        signedUpAt: r.signed_up_at,
        waiverText: r.waiver_text || null,
      })),
    })
  } catch (error) {
    console.error('task approvals fetch failed:', error)
    return res.status(500).json({ error: 'Could not load sign-ups waiting for you.' })
  }
})

async function parentDecides(req, res, approve) {
  try {
    const { rows } = await query(
      `SELECT 1 FROM public_task_signups s
         JOIN parent_child_links l ON l.child_id = s.user_id AND l.parent_id = $2
        WHERE s.id = $1`,
      [req.params.signupId, req.auth.sub],
    )
    if (rows.length === 0) return res.status(403).json({ error: 'That sign-up is not from a child linked to you.' })
    const result = await decideParentOk(req.params.signupId, approve)
    if (!result.ok) return res.status(result.code).json({ error: result.error })
    return res.json({ ok: true, status: result.status })
  } catch (error) {
    console.error('parent task decision failed:', error)
    return res.status(500).json({ error: 'Could not save your decision.' })
  }
}

router.post('/task-approvals/:signupId/approve', limiter, requireDb, requireAuth('parent'), (req, res) => parentDecides(req, res, true))
router.post('/task-approvals/:signupId/decline', limiter, requireDb, requireAuth('parent'), (req, res) => parentDecides(req, res, false))

// --- Weekly digest preference (the signed-in half of the unsubscribe link) ---
//
// The digest already has a public two-step unsubscribe for the link in the
// email. A parent who is looking straight at the dashboard should not have to
// go and find that email to turn the thing off, or to turn it back on — which
// the link cannot do at all.
router.get('/digest-preference', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const { rows } = await query('SELECT weekly_digest_opt_out, attendance_alerts_opt_out, parent_alert_prefs FROM users WHERE id = $1', [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json(preferenceShape(rows[0]))
  } catch (error) {
    console.error('digest preference read failed:', error)
    return res.status(500).json({ error: 'Could not read your email preference.' })
  }
})

// What the dashboard's notification choices show (#1794): the weekly email,
// check-in notices, and each child alert (approved, sent back, deadline).
function preferenceShape(row) {
  return {
    enabled: !row.weekly_digest_opt_out,
    attendanceAlerts: !row.attendance_alerts_opt_out,
    alerts: cleanParentAlerts(row.parent_alert_prefs),
    emailConfigured: hasEmail(),
  }
}

router.patch('/digest-preference', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  // { enabled } is the weekly email; { attendanceAlerts } the check-in notices (#691);
  // { alerts: { approved, rejected, deadline } } the child alerts (#1794).
  const { enabled, attendanceAlerts, alerts } = req.body || {}
  const alertsPatch = alerts === undefined ? null : readParentAlertsPatch(alerts)
  if ((enabled !== undefined && typeof enabled !== 'boolean') || (attendanceAlerts !== undefined && typeof attendanceAlerts !== 'boolean')
    || (alerts !== undefined && !alertsPatch)
    || (enabled === undefined && attendanceAlerts === undefined && alerts === undefined)) {
    return res.status(400).json({ error: 'enabled must be true or false.' })
  }
  try {
    const { rows } = await query(
      `UPDATE users SET weekly_digest_opt_out = COALESCE($1, weekly_digest_opt_out), attendance_alerts_opt_out = COALESCE($2, attendance_alerts_opt_out),
              parent_alert_prefs = parent_alert_prefs || COALESCE($4::jsonb, '{}'::jsonb)
        WHERE id = $3 RETURNING weekly_digest_opt_out, attendance_alerts_opt_out, parent_alert_prefs`,
      [enabled === undefined ? null : !enabled, attendanceAlerts === undefined ? null : !attendanceAlerts, req.auth.sub, alertsPatch ? JSON.stringify(alertsPatch) : null],
    )
    return res.json(preferenceShape(rows[0]))
  } catch (error) {
    console.error('digest preference update failed:', error)
    return res.status(500).json({ error: 'Could not save your email preference.' })
  }
})

// A parent unlinks a child.
router.delete('/children/:childId', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const lockedUntil = await under13Lock(req.params.childId, req.auth.sub)
    if (lockedUntil) return res.status(403).json({ error: lockedMessage(lockedUntil), lockedUntil })
    await query(
      'DELETE FROM parent_child_links WHERE parent_id = $1 AND child_id = $2',
      [req.auth.sub, req.params.childId],
    )
    return res.json({ ok: true })
  } catch (error) {
    console.error('parent unlink failed:', error)
    return res.status(500).json({ error: 'Could not unlink student.' })
  }
})

// --- Weekly progress digest ------------------------------------------------

// Whether SMTP is configured travels with every digest response. A dry run
// deliberately skips the hasEmail() gate on the routes below so it stays usable
// on a box with no SMTP — but that also let it answer a bare `ok: true` from a
// backend that could not send a thing, which is how the only green run this
// workflow ever had came from a backend whose every real run was failing 503.
// Reporting the flag keeps the dry run useful without letting it read as a
// green light.
function digestResponse(res, win, out) {
  const emailConfigured = hasEmail()
  if (!emailConfigured) {
    console.warn('weekly digest ran with SMTP unconfigured — no digest can actually be sent')
  }
  return res.json({
    ok: true,
    weekStart: win.weekStart,
    emailConfigured,
    ...(emailConfigured ? {} : { warning: 'Email is not configured, so no digest can be sent.' }),
    ...out,
  })
}

// Cron entrypoint — hit weekly by .github/workflows/parent-weekly-digest.yml.
// Always the just-finished Mon–Sun week, every opted-in parent.
router.post('/internal/run-weekly-digest', digestLimiter, requireDb, async (req, res) => {
  const denied = checkCronKey(req)
  if (denied) return res.status(denied.code).json({ error: denied.error })

  const dryRun = req.body?.dryRun === true
  if (!hasEmail() && !dryRun) return res.status(503).json({ error: 'Email is not configured.' })

  try {
    const win = previousWeekWindow()
    const out = await runWeeklyDigest({ ...win, dryRun })
    return digestResponse(res, win, out)
  } catch (error) {
    console.error('run-weekly-digest failed:', error)
    return res.status(500).json({ error: 'Could not run the weekly digest.' })
  }
})

// Admin manual trigger / testing. { weekStart?, parentId?, force?, dryRun? }.
// `force` overrides the parent_digest_sends idempotency table only — never the
// opt-out filter (applied inside buildParentDigests).
router.post('/admin/send-weekly-digest', digestLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { weekStart, parentId, force, dryRun } = req.body || {}
  const isDryRun = dryRun === true
  if (!hasEmail() && !isDryRun) return res.status(503).json({ error: 'Email is not configured.' })
  if (weekStart !== undefined) {
    const s = String(weekStart)
    // Reject well-formed-but-impossible dates ('2025-02-30', '2025-13-01') too —
    // JS rolls them over, so round-trip through Date and compare.
    const d = new Date(`${s}T00:00:00Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
      return res.status(400).json({ error: 'weekStart must be a valid YYYY-MM-DD date.' })
    }
  }

  try {
    const win = weekStart ? weekWindowFromStart(String(weekStart)) : previousWeekWindow()
    const out = await runWeeklyDigest({
      ...win,
      parentId: parentId ? String(parentId) : null,
      force: force === true,
      dryRun: isDryRun,
    })
    return digestResponse(res, win, out)
  } catch (error) {
    console.error('send-weekly-digest failed:', error)
    return res.status(500).json({ error: 'Could not send the weekly digest.' })
  }
})

const UNSUB_STYLE = 'font-family:system-ui,-apple-system,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5'

function unsubPage(message) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VolunTrack</title><body style="${UNSUB_STYLE}"><p>${escapeHtml(message)}</p></body></html>`
}

function unsubConfirmPage(token) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VolunTrack</title><body style="${UNSUB_STYLE}"><p>Unsubscribe from the VolunTrack weekly progress digest emails?</p><form method="post" action="/api/parent/digest/unsubscribe/${escapeHtml(token)}"><button type="submit" style="font-size:1rem;padding:0.5rem 1rem">Unsubscribe</button></form></body></html>`
}

// Public unsubscribe from the digest email. The 64-hex token is the credential
// (no auth). Two-step on purpose: the GET only renders a confirm button, so
// email-security link scanners and client prefetch can't opt a parent out with
// no user action; the POST does the state change. Renders its own pages — there
// is no frontend route for this.
router.get('/digest/unsubscribe/:token', digestLimiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).type('html').send(unsubPage('This link is not valid.'))
  }
  try {
    const { rows } = await query(
      `SELECT weekly_digest_opt_out FROM users WHERE digest_unsub_token = $1 AND role = 'parent'`,
      [token],
    )
    if (rows.length === 0) {
      return res.status(404).type('html').send(unsubPage('This unsubscribe link is invalid or expired.'))
    }
    if (rows[0].weekly_digest_opt_out) {
      return res.status(200).type('html').send(unsubPage("You're already unsubscribed from the weekly progress digest emails."))
    }
    return res.status(200).type('html').send(unsubConfirmPage(token))
  } catch (error) {
    console.error('digest unsubscribe (GET) failed:', error)
    return res.status(500).type('html').send(unsubPage('Something went wrong. Please try again later.'))
  }
})

// Idempotent: a repeat POST still matches the row and returns success.
router.post('/digest/unsubscribe/:token', digestLimiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).type('html').send(unsubPage('This link is not valid.'))
  }
  try {
    const { rowCount } = await query(
      `UPDATE users SET weekly_digest_opt_out = true WHERE digest_unsub_token = $1 AND role = 'parent'`,
      [token],
    )
    if (rowCount === 0) {
      return res.status(404).type('html').send(unsubPage('This unsubscribe link is invalid or expired.'))
    }
    return res.status(200).type('html').send(unsubPage("You've been unsubscribed from the weekly progress digest emails."))
  } catch (error) {
    console.error('digest unsubscribe (POST) failed:', error)
    return res.status(500).type('html').send(unsubPage('Something went wrong. Please try again later.'))
  }
})

// --- A parent's OK by emailed link (no parent account linked) --------------
//
// requestParentOk (school.js) mails the address the child gave for parental
// consent a link here when no parent account is linked. The 64-hex token is
// the credential and works once: the decision clears it. Two-step like the
// unsubscribe above and parentConsent.js: the GET only shows the task and the
// buttons, so a mail scanner or link prefetch can't approve; the POSTs decide.

const TASK_OK_BUTTON = 'font-size:1rem;padding:0.6rem 1.1rem;margin:0 0.5rem 0.5rem 0;cursor:pointer'

function taskOkPage(bodyHtml) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VolunTrack</title><body style="${UNSUB_STYLE}">${bodyHtml}</body></html>`
}

const TASK_OK_GONE = 'This link has already been used or has expired. If you meant to change your answer, ask your child to sign up again and a new link will be sent.'

async function signupForToken(token) {
  const { rows } = await query(
    `SELECT s.id, c.name AS child_name, t.title, t.description, to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.location, t.creator_name,
            CASE WHEN s.waiver_at IS NOT NULL THEN t.waiver_text END AS waiver_text
       FROM public_task_signups s
       JOIN users c ON c.id = s.user_id
       JOIN public_tasks t ON t.id = s.task_id
      WHERE s.parent_ok_token = $1 AND s.status = 'parent_pending'`,
    [token],
  )
  return rows[0] || null
}

router.get('/task-ok/:token', digestLimiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).type('html').send(unsubPage('This link is not valid.'))
  try {
    const s = await signupForToken(token)
    if (!s) return res.status(404).type('html').send(unsubPage(TASK_OK_GONE))
    const when = friendlyWhen(s.date, s.time)
    const action = `/api/parent/task-ok/${escapeHtml(token)}`
    return res.status(200).type('html').send(taskOkPage(
      `<h1 style="font-size:1.3rem">Let ${escapeHtml(s.child_name || 'your child')} join this volunteer task?</h1>
<p><strong>${escapeHtml(s.child_name || 'Your child')}</strong> signed up on VolunTrack and named you as their parent or guardian. Because they are under 13, the organizer won't see the sign-up until you approve it.</p>
<h2 style="font-size:1.1rem">${escapeHtml(s.title)}</h2>
${s.description ? `<p>${escapeHtml(s.description)}</p>` : ''}
${when ? `<p><strong>When:</strong> ${escapeHtml(when)}</p>` : ''}
${s.location ? `<p><strong>Where:</strong> ${escapeHtml(s.location)}</p>` : ''}
${s.creator_name ? `<p><strong>Organizer:</strong> ${escapeHtml(s.creator_name)}</p>` : ''}
${s.waiver_text ? `<h2 style="font-size:1.05rem">The organizer's waiver</h2><div style="white-space:pre-line;border:1px solid #ccc;border-radius:8px;padding:10px 12px;max-height:18rem;overflow:auto">${escapeHtml(s.waiver_text)}</div><p><strong>By pressing Approve, you also agree to this waiver on your child's behalf.</strong></p>` : ''}
<p>If you approve, the organizer sees your child's name and email and confirms the sign-up. If you decline, nothing is shared with the organizer.</p>
<form method="post" action="${action}/approve" style="display:inline"><button type="submit" style="${TASK_OK_BUTTON}">Approve</button></form>
<form method="post" action="${action}/decline" style="display:inline"><button type="submit" style="${TASK_OK_BUTTON}">Decline</button></form>`,
    ))
  } catch (error) {
    console.error('parent task OK (GET) failed:', error)
    return res.status(500).type('html').send(unsubPage('Something went wrong. Please try again later.'))
  }
})

async function decideByToken(req, res, approve) {
  const token = String(req.params.token || '')
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).type('html').send(unsubPage('This link is not valid.'))
  try {
    const s = await signupForToken(token)
    if (!s) return res.status(404).type('html').send(unsubPage(TASK_OK_GONE))
    const result = await decideParentOk(s.id, approve)
    if (!result.ok) return res.status(result.code).type('html').send(unsubPage(result.error))
    const name = s.child_name || 'Your child'
    const text = !approve
      ? `Declined. ${name}'s sign-up for ${s.title} was not sent to the organizer.`
      : result.status === 'waitlisted'
        ? `Thank you. ${s.title} filled up while you were deciding, so ${name} is on its waitlist and moves up if a spot opens.`
        : `Thank you. ${name}'s sign-up for ${s.title} has gone to the organizer, who will confirm it.`
    return res.status(200).type('html').send(unsubPage(text))
  } catch (error) {
    console.error('parent task OK (POST) failed:', error)
    return res.status(500).type('html').send(unsubPage('Something went wrong. Please try again later.'))
  }
}

router.post('/task-ok/:token/approve', digestLimiter, requireDb, (req, res) => decideByToken(req, res, true))
router.post('/task-ok/:token/decline', digestLimiter, requireDb, (req, res) => decideByToken(req, res, false))

export default router
