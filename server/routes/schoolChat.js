import express from 'express'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { requireAuth, verifySchoolChatToken } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { uid } from '../ids.js'
import { notify } from '../notifications.js'
import { clubScope, inScope } from '../clubScope.js'

// Messages with your school (#1174). A student writes to their school's
// admins and co-admins (one chat per student per school); the school answers
// from Messages on its dashboard. A student whose account went inactive
// (#1170) can't sign in, so the sign-in page hands them a 2-hour chat token
// (x-school-chat-token, refusePaused() in auth.js) good only here: that's how
// they ask their school to make it active again. A co-admin limited to some
// students (clubScope) sees only those students' chats. Messages are kept
// 365 days.
const router = express.Router()
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Database not configured.' }))
const readLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
const sendLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 60, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })

export const MAX_MESSAGE = 2000
export const KEEP_DAYS = 365
// The other side is told (bell + push) at most this often per chat.
const NOTIFY_EVERY_MINUTES = 15

export function cleanBody(raw) {
  const body = typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').trim() : ''
  if (!body) return { error: 'Write a message first.' }
  if (body.length > MAX_MESSAGE) return { error: `Keep it under ${MAX_MESSAGE} characters.` }
  return { body }
}

// The student this request is for: a signed-in student, or an inactive one
// holding a chat token. Must be linked to a school.
async function studentFor(req) {
  let id = null
  if (req.auth?.role === 'student') id = req.auth.sub
  else if (!req.auth) id = verifySchoolChatToken(req.get('x-school-chat-token'))?.sub || null
  if (!id) return null
  const { rows: [u] } = await query(
    `SELECT u.id, u.name, u.school_id, u.inactive_at, s.name AS school_name
       FROM users u JOIN schools s ON s.id = u.school_id
      WHERE u.id = $1 AND u.role = 'student'`,
    [id],
  )
  return u || null
}

const shapeMessages = (rows) => rows.map((m) => ({ id: m.id, sender: m.sender, from: m.from_name || null, body: m.body, at: m.created_at }))

async function messagesOf(chatId) {
  const { rows } = await query(
    `SELECT m.id, m.sender, m.body, m.created_at, CASE WHEN m.sender = 'school' THEN u.name END AS from_name
       FROM school_chat_messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.chat_id = $1 AND m.created_at > now() - interval '${KEEP_DAYS} days'
      ORDER BY m.created_at LIMIT 500`,
    [chatId],
  )
  return shapeMessages(rows)
}

const prune = () => query(`DELETE FROM school_chat_messages WHERE created_at < now() - interval '${KEEP_DAYS} days'`).catch(() => {})

// --- The student's side -------------------------------------------------------

router.get('/mine', readLimiter, requireDb, async (req, res) => {
  try {
    const me = await studentFor(req)
    if (!me) return res.status(req.auth || req.get('x-school-chat-token') ? 404 : 401).json({ error: 'Link your account to a school first.' })
    const { rows: [chat] } = await query(
      'UPDATE school_chats SET student_read_at = now() WHERE school_id = $1 AND student_id = $2 RETURNING id, status',
      [me.school_id, me.id],
    )
    return res.json({
      schoolName: me.school_name,
      inactive: !!me.inactive_at,
      chat: chat ? { id: chat.id, status: chat.status } : null,
      messages: chat ? await messagesOf(chat.id) : [],
    })
  } catch (error) {
    console.error('school chat load failed:', error.message)
    return res.status(500).json({ error: 'Could not load your messages.' })
  }
})

// Is there a reply the student hasn't read? For the dot on the Help button.
router.get('/mine/unread', readLimiter, requireDb, requireAuth('student'), async (req, res) => {
  try {
    const { rows: [c] } = await query(
      `SELECT (c.last_school_at IS NOT NULL AND c.last_school_at > c.student_read_at) AS unread
         FROM school_chats c JOIN users u ON u.id = c.student_id AND u.school_id = c.school_id
        WHERE c.student_id = $1`,
      [req.auth.sub],
    )
    return res.json({ unread: !!c?.unread })
  } catch {
    return res.json({ unread: false })
  }
})

router.post('/mine/messages', sendLimiter, requireDb, async (req, res) => {
  const { body, error } = cleanBody(req.body?.body)
  if (error) return res.status(400).json({ error })
  try {
    const me = await studentFor(req)
    if (!me) return res.status(req.auth || req.get('x-school-chat-token') ? 404 : 401).json({ error: 'Link your account to a school first.' })
    const { rows: [prev] } = await query('SELECT last_student_at FROM school_chats WHERE school_id = $1 AND student_id = $2', [me.school_id, me.id])
    const { rows: [chat] } = await query(
      `INSERT INTO school_chats (id, school_id, student_id, last_student_at, student_read_at, updated_at)
       VALUES ($1, $2, $3, now(), now(), now())
       ON CONFLICT (school_id, student_id) DO UPDATE
         SET status = 'open', last_student_at = now(), student_read_at = now(), updated_at = now()
       RETURNING id`,
      [uid('sch'), me.school_id, me.id],
    )
    chat.before = prev?.last_student_at || null
    await query('INSERT INTO school_chat_messages (id, chat_id, sender, sender_id, body) VALUES ($1, $2, $3, $4, $5)', [uid('scm'), chat.id, 'student', me.id, body])
    const quiet = !chat.before || new Date(chat.before) < new Date(Date.now() - NOTIFY_EVERY_MINUTES * 60_000)
    if (quiet) tellSchool(me, body)
    prune()
    return res.status(201).json({ ok: true, chatId: chat.id, messages: await messagesOf(chat.id) })
  } catch (error) {
    console.error('school chat send failed:', error.message)
    return res.status(500).json({ error: 'Could not send your message.' })
  }
})

// Bell + push to the school's admins and the co-admins who can see this student.
async function tellSchool(student, body) {
  try {
    const { rows } = await query(`SELECT id FROM users WHERE school_id = $1 AND role IN ('school', 'school_staff')`, [student.school_id])
    for (const a of rows) {
      if (!inScope(await clubScope(a.id), student.id)) continue
      notify(a.id, {
        kind: 'school_message',
        title: `${student.name || 'A student'} sent your school a message${student.inactive_at ? ' (their account is inactive)' : ''}`,
        body,
        link: '/school/dashboard/messages',
      })
    }
  } catch (error) {
    console.error('school chat notify failed:', error.message)
  }
}

// --- The school's side --------------------------------------------------------

const school = [readLimiter, requireDb, requireAuth('school', 'school_staff')]

async function mySchool(req) {
  const { rows: [me] } = await query('SELECT school_id FROM users WHERE id = $1', [req.auth.sub])
  return me?.school_id || null
}

router.get('/school', ...school, async (req, res) => {
  try {
    const schoolId = await mySchool(req)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    const scope = await clubScope(req.auth.sub)
    const { rows } = await query(
      `SELECT c.id, c.status, c.updated_at, c.student_id, u.name, u.email, u.inactive_at,
              (c.last_student_at IS NOT NULL AND (c.school_read_at IS NULL OR c.last_student_at > c.school_read_at)) AS unread,
              (SELECT body FROM school_chat_messages m WHERE m.chat_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_body,
              (SELECT sender FROM school_chat_messages m WHERE m.chat_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_sender
         FROM school_chats c JOIN users u ON u.id = c.student_id AND u.school_id = c.school_id
        WHERE c.school_id = $1
        ORDER BY c.updated_at DESC LIMIT 200`,
      [schoolId],
    )
    const chats = rows.filter((r) => inScope(scope, r.student_id)).map((r) => ({
      id: r.id,
      status: r.status,
      updatedAt: r.updated_at,
      student: { id: r.student_id, name: r.name, email: r.email, inactive: !!r.inactive_at },
      unread: !!r.unread,
      last: r.last_body ? { body: r.last_body.slice(0, 140), sender: r.last_sender } : null,
    }))
    return res.json({ chats })
  } catch (error) {
    console.error('school chats list failed:', error.message)
    return res.status(500).json({ error: 'Could not load messages.' })
  }
})

router.get('/school/unread', ...school, async (req, res) => {
  try {
    const schoolId = await mySchool(req)
    const scope = await clubScope(req.auth.sub)
    const { rows } = await query(
      `SELECT c.student_id FROM school_chats c JOIN users u ON u.id = c.student_id AND u.school_id = c.school_id
        WHERE c.school_id = $1 AND c.last_student_at IS NOT NULL AND (c.school_read_at IS NULL OR c.last_student_at > c.school_read_at)`,
      [schoolId],
    )
    return res.json({ unread: rows.filter((r) => inScope(scope, r.student_id)).length })
  } catch {
    return res.json({ unread: 0 })
  }
})

// One chat this school may see, or null.
async function chatHere(req) {
  const schoolId = await mySchool(req)
  const { rows: [c] } = await query(
    `SELECT c.id, c.status, c.student_id, u.name, u.email, u.inactive_at, u.student_id_number IS NOT NULL AS has_id_number
       FROM school_chats c JOIN users u ON u.id = c.student_id AND u.school_id = c.school_id
      WHERE c.id = $1 AND c.school_id = $2`,
    [String(req.params.id), schoolId],
  )
  if (!c || !inScope(await clubScope(req.auth.sub), c.student_id)) return null
  return c
}

router.get('/school/:id', ...school, async (req, res) => {
  try {
    const c = await chatHere(req)
    if (!c) return res.status(404).json({ error: 'Conversation not found.' })
    await query('UPDATE school_chats SET school_read_at = now() WHERE id = $1', [c.id])
    return res.json({
      chat: { id: c.id, status: c.status },
      student: { id: c.student_id, name: c.name, email: c.email, inactive: !!c.inactive_at },
      messages: await messagesOf(c.id),
    })
  } catch (error) {
    console.error('school chat open failed:', error.message)
    return res.status(500).json({ error: 'Could not load the conversation.' })
  }
})

router.post('/school/:id/messages', sendLimiter, requireDb, requireAuth('school', 'school_staff'), async (req, res) => {
  const { body, error } = cleanBody(req.body?.body)
  if (error) return res.status(400).json({ error })
  try {
    const c = await chatHere(req)
    if (!c) return res.status(404).json({ error: 'Conversation not found.' })
    const { rows: [before] } = await query('SELECT last_school_at FROM school_chats WHERE id = $1', [c.id])
    await query('INSERT INTO school_chat_messages (id, chat_id, sender, sender_id, body) VALUES ($1, $2, $3, $4, $5)', [uid('scm'), c.id, 'school', req.auth.sub, body])
    await query(`UPDATE school_chats SET status = 'open', last_school_at = now(), school_read_at = now(), updated_at = now() WHERE id = $1`, [c.id])
    const quiet = !before?.last_school_at || new Date(before.last_school_at) < new Date(Date.now() - NOTIFY_EVERY_MINUTES * 60_000)
    if (quiet && !c.inactive_at) {
      notify(c.student_id, { kind: 'school_message', title: 'Your school replied to your message', body, link: '/school-chat' })
    }
    prune()
    return res.status(201).json({ ok: true, messages: await messagesOf(c.id) })
  } catch (error) {
    console.error('school chat reply failed:', error.message)
    return res.status(500).json({ error: 'Could not send the reply.' })
  }
})

router.post('/school/:id/close', ...school, async (req, res) => {
  try {
    const c = await chatHere(req)
    if (!c) return res.status(404).json({ error: 'Conversation not found.' })
    await query(`UPDATE school_chats SET status = 'closed', school_read_at = now() WHERE id = $1`, [c.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('school chat close failed:', error.message)
    return res.status(500).json({ error: 'Could not close it.' })
  }
})

export default router
