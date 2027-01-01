import express from 'express'
import rateLimit from '../limiter.js'
import validator from 'validator'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { sameSideSql } from '../mainAdmin.js'
import { requireAuth } from '../auth.js'
import { verifyTurnstile } from '../turnstile.js'
import { sendEmail, emailFooterHtml } from '../email.js'
import { escapeHtml } from '../html.js'
import { requestLang, et, emailLang } from '../emailStrings.js'
import { createFeedbackIssue, setFeedbackIssueState, hasIssueFiling } from '../github.js'
import { requireOwnerOk } from '../approvals.js'
import { notifyAdmins, notifyAdminsWithArea } from '../adminNotify.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'

const router = express.Router()

// Public submission endpoint is spam-prone — keep it tighter than the
// general API limiter.
const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// Where a conversation stands (#1164): its saved status, except that a message
// from them newer than the status makes it 'open' again. Used by the Inbox
// list and the needs-attention count.
export const EFFECTIVE_STATUS_SQL = `CASE
          WHEN st.status IS NULL THEN 'open'
          WHEN latest.direction = 'inbound' AND latest.created_at > st.updated_at THEN 'open'
          ELSE st.status END`

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX, keyGenerator: perPersonKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// Shape of a customer account code (server/ids.js generateAccountCode).
// Checked before any lookup so malformed input never reaches the database.
const ACCOUNT_CODE_RE = /^VT-(SCH|ORG)-[A-Z2-9]{6}$/

// This is the one public endpoint that confirms whether an account code is
// real, so it is deliberately much tighter than `limiter` — enough for a
// customer typing their ID once, slow enough to make guessing impractical.
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// Resolves a code to the school or organization that owns it, or null.
async function lookupAccountCode(code) {
  if (!ACCOUNT_CODE_RE.test(code)) return null
  const { rows } = await query(
    `SELECT name FROM schools WHERE account_code = $1
     UNION ALL
     SELECT name FROM organizations WHERE account_code = $1`,
    [code],
  )
  return rows[0] || null
}

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// Public: the contact form checks a typed customer ID against real accounts
// so someone can't send a partnership enquiry quoting an ID that doesn't exist.
router.get('/verify-account/:code', verifyLimiter, requireDb, async (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase()
  if (!ACCOUNT_CODE_RE.test(code)) {
    return res.status(400).json({ valid: false, error: "That doesn't look like a VolunTrack account ID." })
  }
  try {
    const match = await lookupAccountCode(code)
    return res.json(match ? { valid: true, name: match.name } : { valid: false })
  } catch (error) {
    console.error('verify account code failed:', error)
    return res.status(500).json({ error: 'Could not check that ID.' })
  }
})

// The Contact form's topics that become a bug report or feature request.
const FEEDBACK_SUBJECTS = { 'Bug report': 'bug', 'Feature request': 'feature' }

// Submit a contact-form message (public). Starts a new thread.
// "I am a…" on the Contact form (#1137).
const SENDER_ROLES = ['student', 'parent', 'volunteer', 'school', 'organization', 'other']
const SENDER_ROLE_OF_ACCOUNT = { student: 'student', parent: 'parent', volunteer: 'volunteer', school: 'school', school_staff: 'school', org: 'organization', admin: 'other' }

router.post('/', submitLimiter, requireDb, verifyTurnstile(), async (req, res) => {
  const name = String(req.body.name || '').trim()
  const email = String(req.body.email || '').trim().toLowerCase()
  const subject = String(req.body.subject || '').trim() || 'General question'
  const message = String(req.body.message || '').trim()
  // Optional, and only offered for partnership enquiries. Free text from an
  // unauthenticated form — a hint for the admin, never proof of identity.
  const accountCode = String(req.body.accountCode || '').trim().toUpperCase()
  // Same posture, but never a reason to reject the message — see db.js.
  const couponCode = String(req.body.couponCode || '').trim().toUpperCase().replace(/\s+/g, '')
  // "I am a…" (#1137). Signed in, the account's own kind wins over the form.
  const accountKind = req.auth ? SENDER_ROLE_OF_ACCOUNT[req.auth.role] : null
  const picked = String(req.body.senderRole || '')
  const senderRole = accountKind || (SENDER_ROLES.includes(picked) ? picked : null)

  if (!name || name.length > 100) return res.status(400).json({ error: 'Invalid name.' })
  if (!email || !validator.isEmail(email) || email.length > 254) return res.status(400).json({ error: 'Invalid email.' })
  if (!message || message.length > 5000) return res.status(400).json({ error: 'Invalid message.' })
  if (subject.length > 200) return res.status(400).json({ error: 'Invalid subject.' })
  if (couponCode.length > 24) return res.status(400).json({ error: 'Invalid coupon code.' })

  // Re-checked here, not just in the browser, so a scripted POST can't attach
  // a made-up ID to a message.
  if (accountCode) {
    if (!ACCOUNT_CODE_RE.test(accountCode)) {
      return res.status(400).json({ error: "That doesn't look like a VolunTrack account ID (e.g. VT-SCH-4F2K9A). Leave it blank if you don't have one." })
    }
    try {
      if (!(await lookupAccountCode(accountCode))) {
        return res.status(400).json({ error: 'No VolunTrack account has that ID. Double-check it against your invoice, or leave it blank.' })
      }
    } catch (error) {
      console.error('contact account code lookup failed:', error)
      return res.status(500).json({ error: 'Failed to send message.' })
    }
  }

  try {
    const id = uid('cmsg')
    await query(
      `INSERT INTO contact_messages (id, thread_id, direction, name, email, subject, message, account_code, coupon_code, language, sender_role, sender_signed_in)
       VALUES ($1, $1, 'inbound', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [id, name, email, subject, message, accountCode || null, couponCode || null, requestLang(req), senderRole, Boolean(accountKind)],
    )
    // A bug report or feature request also waits in Admin → Bugs & requests
    // for approval (#1065). Nothing goes public until an admin approves it.
    const feedbackKind = FEEDBACK_SUBJECTS[subject]
    if (feedbackKind) {
      await query(
        `INSERT INTO feedback_items (id, thread_id, kind) VALUES ($1, $2, $3) ON CONFLICT (thread_id) DO NOTHING`,
        [uid('fb'), id, feedbackKind],
      )
    }

    // The message is already saved for Admin → Inbox; this is the heads-up.
    // Falls back to the admin's own address — the old hard-coded Google Group
    // was deleted, and mail to it went nowhere.
    const to = process.env.CONTACT_EMAIL || process.env.ADMIN_EMAIL || process.env.EMAIL_USER
    const accountLine = accountCode ? `Customer ID: ${escapeHtml(accountCode)}<br>` : ''
    const couponLine = couponCode ? `Coupon: ${escapeHtml(couponCode)}<br>` : ''
    // A link straight to this conversation in Admin → Inbox.
    const site = (process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/$/, '')
    const openLine = site ? `<br><br><a href="${escapeHtml(`${site}/admin/inbox?thread=${encodeURIComponent(id)}`)}">Open it in Work → Inbox</a>` : ''
    const body = `New contact message from ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;<br>Subject: ${escapeHtml(subject)}<br>${accountLine}${couponLine}<br>${escapeHtml(message).replace(/\n/g, '<br>')}${openLine}`
    if (to) await sendEmail({ to, subject: `VolunTrack contact: ${subject}`, html: body })
    // And a bell notice (push too, when on) for admins with the Inbox (#1708).
    notifyAdminsWithArea('inbox', {
      kind: 'admin_inbox', title: `New message from ${name}: ${subject}`, body: String(message).slice(0, 200),
      link: `/admin/inbox?thread=${encodeURIComponent(id)}`,
    })

    return res.status(201).json({ ok: true, threadId: id })
  } catch (error) {
    console.error('contact submit failed:', error)
    return res.status(500).json({ error: 'Failed to send message.' })
  }
})

// List threads (admin only) — one row per thread. Shows the original
// submitter's name/message (not whichever message is newest, which after a
// reply would otherwise be the admin's own outbound text), alongside the
// latest activity's direction/timestamp so the UI can flag "awaiting reply".
router.get('/admin/threads', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT
        first.thread_id, first.name, first.email, first.subject, first.message, first.account_code, first.coupon_code, first.language, first.sender_role, first.sender_signed_in,
        COALESCE(
          (SELECT s.name FROM schools s WHERE s.account_code = first.account_code),
          (SELECT o.name FROM organizations o WHERE o.account_code = first.account_code)
        ) AS account_name,
        latest.direction, latest.created_at,
        (SELECT COUNT(*) FROM contact_messages m2 WHERE m2.thread_id = first.thread_id) AS message_count,
        st.assigned_to, au.name AS assigned_name, st.updated_at AS state_at, ub.name AS state_by,
        ${EFFECTIVE_STATUS_SQL} AS state
      FROM (
        SELECT DISTINCT ON (thread_id) thread_id, name, email, subject, message, account_code, coupon_code, language, sender_role, sender_signed_in
        FROM contact_messages
        ORDER BY thread_id, created_at ASC
      ) first
      JOIN (
        SELECT DISTINCT ON (thread_id) thread_id, direction, created_at
        FROM contact_messages
        ORDER BY thread_id, created_at DESC
      ) latest USING (thread_id)
      LEFT JOIN contact_thread_state st ON st.thread_id = first.thread_id
      LEFT JOIN users au ON au.id = st.assigned_to AND au.role = 'admin'
      LEFT JOIN users ub ON ub.id = st.updated_by
    `)
    rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    const { rows: admins } = await query(`SELECT u.id, u.name, (u.admin_away_at IS NOT NULL) AS away FROM users u WHERE u.role = 'admin' AND ${sameSideSql('u', '$1')} ORDER BY u.name`, [req.auth.sub])
    return res.json({ threads: rows, admins, me: req.auth.sub })
  } catch (error) {
    console.error('list contact threads failed:', error)
    return res.status(500).json({ error: 'Could not fetch messages.' })
  }
})

// PUT /api/contact/admin/threads/:id/state { assignedTo?, status? } (#1164):
// assign a conversation to an admin (or nobody, null) and/or set where it
// stands. Only current admins can be assigned. Answers the new state.
export const THREAD_STATUSES = ['open', 'waiting', 'done']
router.put('/admin/threads/:id/state', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const threadId = String(req.params.id)
  const body = req.body || {}
  const setAssign = Object.hasOwn(body, 'assignedTo')
  const setStatus = Object.hasOwn(body, 'status')
  if (!setAssign && !setStatus) return res.status(400).json({ error: 'Nothing to change.' })
  if (setStatus && !THREAD_STATUSES.includes(body.status)) return res.status(400).json({ error: 'Pick open, waiting or done.' })
  try {
    const { rows: [t] } = await query('SELECT 1 FROM contact_messages WHERE thread_id = $1 LIMIT 1', [threadId])
    if (!t) return res.status(404).json({ error: 'Thread not found.' })
    let assignee = null
    if (setAssign && body.assignedTo) {
      const { rows: [a] } = await query(`SELECT id, name, admin_away_at FROM users WHERE id = $1 AND role = 'admin'`, [String(body.assignedTo)])
      if (!a) return res.status(400).json({ error: 'That person isn’t an admin.' })
      // Away mode (#1236): nobody else can hand an away admin new work.
      if (a.admin_away_at && a.id !== req.auth.sub) return res.status(409).json({ error: `${a.name || 'That admin'} is away right now. Pick someone else.` })
      assignee = a.id
    }
    const { rows: [st] } = await query(
      `INSERT INTO contact_thread_state (thread_id, assigned_to, status, updated_by)
       VALUES ($1, $2, COALESCE($3, 'open'), $4)
       ON CONFLICT (thread_id) DO UPDATE SET
         assigned_to = CASE WHEN $5 THEN $2 ELSE contact_thread_state.assigned_to END,
         status = COALESCE($3, contact_thread_state.status),
         updated_by = $4, updated_at = now()
       RETURNING assigned_to, status, updated_at`,
      [threadId, assignee, setStatus ? body.status : null, req.auth.sub, setAssign],
    )
    if (assignee && assignee !== req.auth.sub) {
      query(
        `SELECT (SELECT name FROM users WHERE id = $2) AS who,
                (SELECT COALESCE(NULLIF(subject, ''), name) FROM contact_messages WHERE thread_id = $1 ORDER BY created_at LIMIT 1) AS about`,
        [threadId, req.auth.sub],
      ).then(({ rows: [r] }) => notifyAdmins([assignee], {
        kind: 'admin_assigned', title: `${r?.who || 'An admin'} gave you an Inbox conversation`, body: r?.about || '', link: `/admin/inbox?thread=${encodeURIComponent(threadId)}`,
      })).catch(() => {})
    }
    return res.json({ assignedTo: st.assigned_to, status: st.status, updatedAt: st.updated_at })
  } catch (error) {
    console.error('thread state failed:', error.message)
    return res.status(500).json({ error: 'Could not update that conversation.' })
  }
})

// Saved replies (#1236): answers the team reuses in the Inbox, shared by
// everyone with the Inbox area (the path puts them there). Plain text.
export const MAX_SAVED_REPLIES = 100
const replyJson = (r) => ({ id: r.id, title: r.title, body: r.body, updatedAt: r.updated_at, updatedBy: r.updated_name || null })
function readSavedReply(body) {
  const title = String(body?.title || '').replace(/\s+/g, ' ').trim()
  const text = String(body?.body || '').replace(/\r\n/g, '\n').trim()
  if (!title || title.length > 80) return { error: 'Give it a name of up to 80 characters.' }
  if (!text || text.length > 4000) return { error: 'Write the reply (up to 4000 characters).' }
  return { title, text }
}

router.get('/admin/saved-replies', limiter, requireDb, requireAuth('admin'), async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT r.*, u.name AS updated_name FROM admin_saved_replies r LEFT JOIN users u ON u.id = r.updated_by ORDER BY lower(r.title)`,
    )
    return res.json({ replies: rows.map(replyJson), max: MAX_SAVED_REPLIES })
  } catch (error) {
    console.error('saved replies list failed:', error.message)
    return res.status(500).json({ error: 'Could not load saved replies.' })
  }
})

router.post('/admin/saved-replies', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const r = readSavedReply(req.body)
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM admin_saved_replies')
    if (n >= MAX_SAVED_REPLIES) return res.status(409).json({ error: `At most ${MAX_SAVED_REPLIES} saved replies. Delete one first.` })
    const { rows: [row] } = await query(
      `INSERT INTO admin_saved_replies (id, title, body, created_by, updated_by) VALUES ($1, $2, $3, $4, $4) RETURNING *`,
      [uid('srep'), r.title, r.text, req.auth.sub],
    )
    return res.status(201).json({ reply: replyJson(row) })
  } catch (error) {
    console.error('saved reply create failed:', error.message)
    return res.status(500).json({ error: 'Could not save the reply.' })
  }
})

router.put('/admin/saved-replies/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const r = readSavedReply(req.body)
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const { rows: [row] } = await query(
      `UPDATE admin_saved_replies SET title = $2, body = $3, updated_by = $4, updated_at = now() WHERE id = $1 RETURNING *`,
      [String(req.params.id), r.title, r.text, req.auth.sub],
    )
    if (!row) return res.status(404).json({ error: 'That saved reply was deleted.' })
    return res.json({ reply: replyJson(row) })
  } catch (error) {
    console.error('saved reply update failed:', error.message)
    return res.status(500).json({ error: 'Could not save the reply.' })
  }
})

router.delete('/admin/saved-replies/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM admin_saved_replies WHERE id = $1', [String(req.params.id)])
    if (!rowCount) return res.status(404).json({ error: 'That saved reply was already deleted.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('saved reply delete failed:', error.message)
    return res.status(500).json({ error: 'Could not delete the reply.' })
  }
})

// Full thread history (admin only).
router.get('/admin/threads/:id/messages', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT id, direction, name, email, subject, message, created_at FROM contact_messages WHERE thread_id = $1 ORDER BY created_at ASC',
      [req.params.id],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Thread not found.' })
    return res.json({ messages: rows })
  } catch (error) {
    console.error('get contact thread failed:', error)
    return res.status(500).json({ error: 'Could not fetch thread.' })
  }
})

// Send a reply email and append it to the thread (admin only).
router.post('/admin/threads/:id/reply', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const message = String(req.body.message || '').trim()
  if (!message) return res.status(400).json({ error: 'Message is required.' })
  // The topic in the sender's language (#757), from the admin's draft; the
  // stored English topic otherwise.
  const topic = String(req.body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120)

  try {
    const { rows } = await query(
      'SELECT email, subject, language FROM contact_messages WHERE thread_id = $1 ORDER BY created_at ASC LIMIT 1',
      [req.params.id],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Thread not found.' })
    const { email, subject } = rows[0]
    // The admin writes the reply itself; our sign-off is in the sender's language (#1851).
    const lang = emailLang(rows[0].language)

    const html = message.split('\n').map((line) => `<p>${escapeHtml(line) || '&nbsp;'}</p>`).join('') + emailFooterHtml(lang)
    const result = await sendEmail({ to: email, subject: `Re: ${topic || subject || et(lang, 'Your message to VolunTrack')}`, html })

    const id = uid('cmsg')
    await query(
      `INSERT INTO contact_messages (id, thread_id, direction, name, email, subject, message)
       VALUES ($1, $2, 'outbound', 'VolunTrack', $3, $4, $5)`,
      [id, req.params.id, email, subject, message],
    )
    // Replying puts it on them (#1164), and makes the replier its owner if
    // nobody had it. A 'done' conversation stays done.
    await query(
      `INSERT INTO contact_thread_state (thread_id, assigned_to, status, updated_by) VALUES ($1, $2, 'waiting', $2)
       ON CONFLICT (thread_id) DO UPDATE SET
         assigned_to = COALESCE(contact_thread_state.assigned_to, $2),
         status = CASE WHEN contact_thread_state.status = 'done' THEN 'done' ELSE 'waiting' END,
         updated_by = $2, updated_at = now()`,
      [req.params.id, req.auth.sub],
    ).catch((e) => console.error('thread state after reply failed:', e.message))

    return res.json({ ok: true, sent: result.sent })
  } catch (error) {
    console.error('contact reply failed:', error)
    return res.status(500).json({ error: 'Could not send reply.' })
  }
})

// Delete an entire thread (admin only).
router.delete('/admin/threads/:id', limiter, requireDb, requireAuth('admin'), requireOwnerOk('inbox.delete'), async (req, res) => {
  try {
    await query('DELETE FROM contact_messages WHERE thread_id = $1', [req.params.id])
    await query('DELETE FROM contact_thread_state WHERE thread_id = $1', [req.params.id])
    // An approved item stays on /status; one nobody approved goes with it.
    await query(`DELETE FROM feedback_items WHERE thread_id = $1 AND status IN ('pending', 'declined')`, [req.params.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('delete contact thread failed:', error)
    return res.status(500).json({ error: 'Could not delete thread.' })
  }
})

// ── Bugs & requests (#1065) ─────────────────────────────────────────────────
// Admin → Bugs & requests. Under /contact/admin, so it needs the Inbox area.

function feedbackShape(row) {
  return {
    id: row.id,
    threadId: row.thread_id,
    kind: row.kind,
    status: row.status,
    title: row.title,
    summary: row.summary,
    issueUrl: row.issue_url,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    fixedAt: row.fixed_at,
  }
}

router.get('/admin/feedback', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT f.*, m.name, m.email, m.message
        FROM feedback_items f
        LEFT JOIN contact_messages m ON m.id = f.thread_id
       ORDER BY (f.status = 'pending') DESC, f.created_at DESC
       LIMIT 300
    `)
    return res.json({
      issueFiling: hasIssueFiling(),
      items: rows.map((r) => ({ ...feedbackShape(r), name: r.name, email: r.email, message: r.message })),
    })
  } catch (error) {
    console.error('list feedback failed:', error)
    return res.status(500).json({ error: 'Could not load bug reports and requests.' })
  }
})

function readPublicText(body) {
  const title = String(body.title || '').replace(/[\r\n]+/g, ' ').trim()
  const summary = String(body.summary || '').trim()
  if (title.length < 3 || title.length > 120) return { error: 'Give it a title of 3 to 120 characters.' }
  if (summary.length > 1000) return { error: 'Keep the summary under 1,000 characters.' }
  return { title, summary }
}

// Approve: publish on /status with the admin's own title and summary, and file
// a GitHub issue (when GITHUB_ISSUE_TOKEN/GITHUB_ISSUE_REPO are set).
router.post('/admin/feedback/:id/approve', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const text = readPublicText(req.body || {})
  if (text.error) return res.status(400).json({ error: text.error })
  try {
    // Claimed in one UPDATE so a double click can't file two issues.
    const { rows } = await query(
      `UPDATE feedback_items SET status = 'approved', title = $2, summary = $3, decided_at = now()
        WHERE id = $1 AND status IN ('pending', 'declined')
        RETURNING *`,
      [req.params.id, text.title, text.summary || null],
    )
    if (rows.length === 0) return res.status(409).json({ error: 'This one was already approved, or it no longer exists.' })
    const item = rows[0]
    const issueUrl = await createFeedbackIssue({ kind: item.kind, title: text.title, summary: text.summary, itemId: item.id })
    if (issueUrl) {
      await query('UPDATE feedback_items SET issue_url = COALESCE(issue_url, $2) WHERE id = $1', [item.id, issueUrl])
      item.issue_url = item.issue_url || issueUrl
    }
    return res.json({ item: feedbackShape(item), issueFiled: Boolean(issueUrl) })
  } catch (error) {
    console.error('approve feedback failed:', error)
    return res.status(500).json({ error: 'Could not approve it.' })
  }
})

router.post('/admin/feedback/:id/decline', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE feedback_items SET status = 'declined', decided_at = now() WHERE id = $1 AND status = 'pending' RETURNING *`,
      [req.params.id],
    )
    if (rows.length === 0) return res.status(409).json({ error: 'Only one waiting for approval can be declined.' })
    return res.json({ item: feedbackShape(rows[0]) })
  } catch (error) {
    console.error('decline feedback failed:', error)
    return res.status(500).json({ error: 'Could not decline it.' })
  }
})

// Edit the public title/summary of an approved item. GitHub keeps its own copy.
router.patch('/admin/feedback/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const text = readPublicText(req.body || {})
  if (text.error) return res.status(400).json({ error: text.error })
  try {
    const { rows } = await query(
      `UPDATE feedback_items SET title = $2, summary = $3 WHERE id = $1 AND status IN ('approved', 'fixed') RETURNING *`,
      [req.params.id, text.title, text.summary || null],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Not found.' })
    return res.json({ item: feedbackShape(rows[0]) })
  } catch (error) {
    console.error('edit feedback failed:', error)
    return res.status(500).json({ error: 'Could not save it.' })
  }
})

// Mark fixed / open again by hand; closes or reopens the GitHub issue too.
router.post('/admin/feedback/:id/status', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const status = req.body?.status
  if (status !== 'fixed' && status !== 'approved') return res.status(400).json({ error: 'Invalid status.' })
  try {
    const { rows } = await query(
      `UPDATE feedback_items SET status = $2, fixed_at = ${status === 'fixed' ? 'now()' : 'NULL'}
        WHERE id = $1 AND status = $3 RETURNING *`,
      [req.params.id, status, status === 'fixed' ? 'approved' : 'fixed'],
    )
    if (rows.length === 0) return res.status(409).json({ error: 'It is already marked that way.' })
    if (rows[0].issue_url) await setFeedbackIssueState(rows[0].issue_url, status === 'fixed' ? 'closed' : 'open')
    return res.json({ item: feedbackShape(rows[0]) })
  } catch (error) {
    console.error('update feedback status failed:', error)
    return res.status(500).json({ error: 'Could not update it.' })
  }
})

// Public: what /status/incidents lists under "Known bugs & requests". Only
// approved items, and only the admin's title and summary.
const publicLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false })
router.get('/known-issues', publicLimiter, async (req, res) => {
  if (!hasDatabase()) return res.json({ items: [] })
  try {
    const { rows } = await query(`
      SELECT id, kind, status, title, summary, issue_url, decided_at, fixed_at
        FROM feedback_items
       WHERE status = 'approved' OR (status = 'fixed' AND fixed_at > now() - interval '90 days')
       ORDER BY (status = 'approved') DESC, COALESCE(fixed_at, decided_at) DESC
       LIMIT 100
    `)
    return res.json({
      items: rows.map((r) => ({
        id: r.id, kind: r.kind, status: r.status, title: r.title, summary: r.summary,
        issueUrl: r.issue_url, approvedAt: r.decided_at, fixedAt: r.fixed_at,
      })),
    })
  } catch (error) {
    console.error('known issues failed:', error)
    return res.status(503).json({ error: 'Could not load known issues.' })
  }
})

// Inbound email webhook (Resend). Disabled until RESEND_API_KEY and
// RESEND_WEBHOOK_SECRET are configured — see agent-email-inbox skill for
// the full setup (domain/receiving address, webhook registration).
//
// NOT mounted on this router: it needs the raw request body for signature
// verification, so it's registered directly on the app in server.js, ahead
// of the global express.json() parser. See handleInboundWebhook below.
export async function handleInboundWebhook(req, res) {
  if (!hasDatabase()) return res.status(200).send('OK')

  const apiKey = process.env.RESEND_API_KEY
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET
  if (!apiKey || !webhookSecret) {
    console.log('[dev] Inbound contact webhook hit but RESEND_API_KEY/RESEND_WEBHOOK_SECRET not set — ignoring.')
    return res.status(200).send('OK')
  }

  try {
    const { Resend } = await import('resend')
    const resend = new Resend(apiKey)

    const payload = req.body.toString()
    const event = resend.webhooks.verify({
      payload,
      headers: {
        'svix-id': req.headers['svix-id'],
        'svix-timestamp': req.headers['svix-timestamp'],
        'svix-signature': req.headers['svix-signature'],
      },
      secret: webhookSecret,
    })

    if (event.type !== 'email.received') return res.status(200).send('OK')

    const sender = String(event.data.from || '').toLowerCase()
    const { data: email } = await resend.emails.receiving.get(event.data.email_id)

    // Match the reply to the most recent thread this sender is part of —
    // only that sender's own address can append to their own thread.
    const { rows } = await query(
      'SELECT thread_id FROM contact_messages WHERE email = $1 ORDER BY created_at DESC LIMIT 1',
      [sender],
    )
    if (rows.length === 0) {
      console.log(`Rejected inbound reply from unrecognized sender: ${sender}`)
      return res.status(200).send('OK')
    }

    const id = uid('cmsg')
    const name = String(event.data.from_name || sender).slice(0, 100)
    const body = String(email?.text || email?.html || '').slice(0, 5000)
    await query(
      `INSERT INTO contact_messages (id, thread_id, direction, name, email, subject, message)
       VALUES ($1, $2, 'inbound', $3, $4, $5, $6)`,
      [id, rows[0].thread_id, name, sender, event.data.subject || null, body],
    )

    return res.status(200).send('OK')
  } catch (error) {
    console.error('inbound contact webhook failed:', error)
    return res.status(400).send('Error')
  }
}

export default router
