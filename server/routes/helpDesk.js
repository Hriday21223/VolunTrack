import express from 'express'
import { isMainAdminEmail, sameSideSql } from '../mainAdmin.js'
import rateLimit from '../limiter.js'
import { createHash } from 'crypto'
import { query, hasDatabase } from '../db.js'
import { uid, generateToken } from '../ids.js'
import { requireAuth } from '../auth.js'
import { verifyTurnstile } from '../turnstile.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { emailMainAdmin, adminAccess, canSeeStudentData, withoutStudentData } from '../adminPermissions.js'
import { cleanSettings, takingChats, estimateMinutes } from '../helpDeskRules.js'
import { escapeHtml } from '../html.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { sendEmail, emailFooterHtml } from '../email.js'
import { et, emailLang } from '../emailStrings.js'
import { etn } from '../adminEmailLang.js'
import { accountSummary, listNotes, addNote, deleteNote } from '../adminUserInfo.js'
import { countWaitingForOwner } from '../approvals.js'
import { notifyAdmins } from '../adminNotify.js'
import { tasksDueFor } from '../adminTasks.js'

// Live help desk (#1128). From the help assistant, a visitor or signed-in
// person presses *Talk to a person* and chats with the admin team; every
// admin (whatever their areas, like Team chat) answers from Admin → Help
// desk. The visitor's credential is a random token kept on their device
// (only its sha256 is stored), sent as X-Help-Token. Both sides poll while
// the chat is open. An admin can save a reply as a help answer, which the
// help assistant then gives to everyone (GET /answers, public).
const router = express.Router()

export const MAX_BODY = 1000
export const MAX_NAME = 80
export const MAX_QUESTION = 200
export const MAX_ANSWER = 2000
const MAX_ANSWERS = 300
// A school's own help answers for its students (#1178).
export const MAX_SCHOOL_ANSWERS = 100
// Pictures (#1130): the device shrinks and re-encodes them (which also drops
// the photo's location data) before sending, so this is a backstop.
export const MAX_IMAGE_BYTES = 700 * 1024
const MAX_IMAGES_PER_CHAT = 10
const MAX_WAITING = 100 // more than this waiting at once → "send a message instead"
const KEEP_DAYS = 90
const ADMIN_EMAIL_EVERY_MS = 15 * 60 * 1000
let lastAdminEmail = 0
let lastPrune = 0

const json = (msg) => ({ error: msg })
// Public and guessable, so keyed on the address only.
const startLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false, message: json('Too many chats started. Please try again later.') })
// The open chat polls every few seconds.
// An admin with a chat open polls the list (5 s) and the chat (4 s): ~405
// requests in 15 minutes, so leave room.
const pollLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: json('Too many requests. Please try again later.') })
const sendLimiter = rateLimit({ windowMs: 60 * 1000, max: 20, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: json('You are sending messages too fast. Wait a moment.') })

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json(json('Server database is not configured.'))
  next()
}

const sha = (t) => createHash('sha256').update(String(t)).digest('hex')

export function cleanText(value, max) {
  const text = String(value ?? '').replace(/\r\n/g, '\n').trim()
  if (!text || text.length > max) return null
  return text
}
export function cleanName(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!text || text.length > MAX_NAME) return null
  return text
}
// A path inside the site only (where they asked from), never a full address.
export function cleanPage(value) {
  const p = String(value ?? '').split(/[?#]/)[0]
  return /^\/[\w\-/]{0,120}$/.test(p) ? p : null
}
// { buf, type } from a data: URL, if it's really a JPEG, PNG or WebP picture
// within the size limit; else null.
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
// A plain switch, so no function is picked by a value from the request.
function looksLike(type, b) {
  switch (type) {
    case 'image/jpeg': return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
    case 'image/png': return b.subarray(0, 8).equals(PNG_MAGIC)
    case 'image/webp': return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'
    default: return false
  }
}
export function parseImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || ''))
  if (!m) return null
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length < 12 || buf.length > MAX_IMAGE_BYTES || !looksLike(m[1], buf)) return null
  return { buf, type: m[1] }
}

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || null

function shapeMessage(m) {
  return { id: m.id, sender: m.sender, body: m.body, image: Boolean(m.has_image), at: m.created_at, name: m.sender !== 'visitor' ? firstName(m.admin_name) : null }
}

// Team notes (#1141) are only ever returned to admins (`team`).
async function messagesAfter(chatId, after, { team = false } = {}) {
  const since = after && !Number.isNaN(Date.parse(after)) ? new Date(after) : new Date(0)
  const { rows } = await query(
    `SELECT m.id, m.sender, m.body, m.image_type IS NOT NULL AS has_image, m.created_at, u.name AS admin_name
       FROM help_chat_messages m LEFT JOIN users u ON u.id = m.admin_id
      WHERE m.chat_id = $1 AND m.created_at > $2 AND ($3 OR m.sender <> 'note')
      ORDER BY m.created_at, m.id LIMIT 300`,
    [chatId, since, team],
  )
  return rows.map(shapeMessage)
}

function prune() {
  if (Date.now() - lastPrune < 60 * 60 * 1000) return
  lastPrune = Date.now()
  query(`DELETE FROM help_chats WHERE created_at < now() - ($1 || ' days')::interval`, [String(KEEP_DAYS)])
    .catch((e) => console.error('help desk prune failed:', e.message))
}

// One note to the main admin when someone starts waiting, at most every 15
// minutes, so a busy day doesn't flood the inbox.
function tellAdmins(name, first) {
  if (Date.now() - lastAdminEmail < ADMIN_EMAIL_EVERY_MS) return
  lastAdminEmail = Date.now()
  const link = `${process.env.FRONTEND_URL || ''}/admin/help-desk`
  emailMainAdmin((lang) => ({
    subject: et(lang, 'Someone is waiting in the VolunTrack help desk'),
    html: `<p>${et(lang, '{name} asked to talk to a person:', { name: `<strong>${escapeHtml(name)}</strong>` })}</p><blockquote>${escapeHtml(first.slice(0, 300))}</blockquote><p><a href="${escapeHtml(link)}">${et(lang, 'Open the help desk')}</a></p>`,
  })).catch(() => {})
}

// The text and picture of a new message, or { error }.
async function readMessage(req, chatId) {
  const hasImage = req.body?.image != null && req.body.image !== ''
  const body = hasImage ? String(req.body?.body ?? '').replace(/\r\n/g, '\n').trim() : cleanText(req.body?.body, MAX_BODY)
  if (!hasImage && !body) return { error: 'Please type a message.' }
  if (body.length > MAX_BODY) return { error: 'That message is too long.' }
  if (!hasImage) return { body }
  const image = parseImage(req.body.image)
  if (!image) return { error: 'That picture can’t be added. Use a JPEG, PNG or WebP picture under 700 KB.' }
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM help_chat_messages WHERE chat_id = $1 AND image_type IS NOT NULL', [chatId])
  if (n >= MAX_IMAGES_PER_CHAT) return { error: `A chat can have up to ${MAX_IMAGES_PER_CHAT} pictures.` }
  return { body, image }
}

async function insertMessage(chatId, sender, adminId, { body, image }) {
  const id = uid('hm')
  await query(
    `INSERT INTO help_chat_messages (id, chat_id, sender, admin_id, body, image_data, image_type) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, chatId, sender, adminId, body, image?.buf || null, image?.type || null],
  )
  return id
}

async function sendImage(res, chatId, messageId) {
  const { rows } = await query('SELECT image_data, image_type FROM help_chat_messages WHERE id = $1 AND chat_id = $2 AND image_type IS NOT NULL', [messageId, chatId])
  if (!rows[0]) return res.status(404).json(json('Picture not found.'))
  res.set({ 'Content-Type': rows[0].image_type, 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': 'inline' })
  return res.send(rows[0].image_data)
}

// The visitor's chat, if the token matches.
async function visitorChat(req) {
  const token = String(req.get('x-help-token') || '')
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const { rows } = await query('SELECT * FROM help_chats WHERE id = $1 AND token_hash = $2', [String(req.params.id), sha(token)])
  return rows[0] || null
}

// Chat hours and the on/off switch (#1132), set by the main admin.
let settingsCache = null
export async function deskSettings() {
  if (settingsCache && Date.now() - settingsCache.at < 30 * 1000) return settingsCache.value
  const { rows } = await query(`SELECT value FROM site_settings WHERE key = 'help_desk_settings'`)
  let raw = rows[0]?.value
  if (typeof raw === 'string') { try { raw = JSON.parse(raw) } catch { raw = null } }
  const value = cleanSettings(raw)
  settingsCache = { value, at: Date.now() }
  return value
}

// Is any admin switched on (#1141)? "On" lasts while their admin panel keeps
// checking in (every 15–30 s), so closing the tab turns them off in 2 min.
let helperCache = null
async function anyHelperOn() {
  if (helperCache && Date.now() - helperCache.at < 10 * 1000) return helperCache.value
  const { rows: [r] } = await query(
    `SELECT EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND help_desk_on AND help_desk_seen_at > now() - interval '2 minutes') AS on`,
  )
  helperCache = { value: Boolean(r.on), at: Date.now() }
  return helperCache.value
}
async function deskOpen() {
  const settings = await deskSettings()
  const helperOn = await anyHelperOn()
  return { settings, helperOn, open: takingChats(settings, new Date(), helperOn), noHelper: takingChats(settings) && !takingChats(settings, new Date(), helperOn) }
}

// How long recent chats waited for the team, in minutes (last 30 days).
async function recentWaits() {
  const { rows } = await query(
    `SELECT EXTRACT(EPOCH FROM (first_reply_at - created_at)) / 60 AS m FROM help_chats
      WHERE first_reply_at IS NOT NULL AND created_at > now() - interval '30 days'
      ORDER BY created_at DESC LIMIT 30`,
  )
  return rows.map((r) => Number(r.m))
}

// 1 = next in line.
async function placeInLine(chat) {
  const { rows: [{ n }] } = await query(
    `SELECT COUNT(*)::int AS n FROM help_chats WHERE status = 'waiting' AND (created_at, id) < ($1, $2)`,
    [chat.created_at, chat.id],
  )
  return n + 1
}

// ── Public ──────────────────────────────────────────────────────────────

// Whether the team is taking new chats, and about how long the wait is.
router.get('/status', pollLimiter, requireDb, async (_req, res) => {
  try {
    const { open: accepting, noHelper } = await deskOpen()
    const { rows: [{ n }] } = await query(`SELECT COUNT(*)::int AS n FROM help_chats WHERE status = 'waiting'`)
    return res.json({ accepting, noHelper, estimateMinutes: accepting ? estimateMinutes(await recentWaits(), n + 1) : null })
  } catch (error) {
    console.error('help desk status failed:', error.message)
    return res.status(500).json(json('Could not load the help desk.'))
  }
})

// Answers the team saved, for the help assistant, plus the signed-in
// person's school's own answers (#1178) first.
router.get('/answers', pollLimiter, requireDb, async (req, res) => {
  try {
    let schoolId = null
    if (req.auth?.sub) {
      const { rows: [me] } = await query('SELECT school_id FROM users WHERE id = $1', [req.auth.sub])
      schoolId = me?.school_id || null
    }
    const { rows } = await query(
      `SELECT question, answer, school_id FROM help_answers
        WHERE school_id IS NULL OR school_id = $2
        ORDER BY (school_id IS NULL), created_at DESC LIMIT $1`,
      [MAX_ANSWERS + MAX_SCHOOL_ANSWERS, schoolId],
    )
    // A school's answers are per person and change the moment a school
    // teaches one, so a signed-in answer is never cached; the browser keys
    // its cache by address alone, and Vary keeps the public copy (ours only)
    // from being handed to a signed-in request or the other way round.
    res.set('Vary', 'Authorization')
    res.set('Cache-Control', req.auth?.sub ? 'no-store' : 'public, max-age=60')
    return res.json({ answers: rows.map((r) => ({ q: r.question, a: r.answer, ...(r.school_id ? { school: true } : {}) })) })
  } catch (error) {
    console.error('help answers failed:', error.message)
    return res.status(500).json(json('Could not load help answers.'))
  }
})

router.post('/chats', startLimiter, requireDb, verifyTurnstile(), async (req, res) => {
  const name = cleanName(req.body?.name)
  const message = cleanText(req.body?.message, MAX_BODY)
  if (!name) return res.status(400).json(json('Please enter your name.'))
  if (!message) return res.status(400).json(json('Please type your question.'))
  try {
    const desk = await deskOpen()
    if (!desk.open) {
      return desk.noHelper
        ? res.status(409).json({ error: 'No one from our team is online right now. Please send us a message instead.', closedHours: true, noHelper: true })
        : res.status(409).json({ error: 'Our team isn’t taking new chats right now. Please send us a message instead.', closedHours: true })
    }
    const { rows: [{ n }] } = await query(`SELECT COUNT(*)::int AS n FROM help_chats WHERE status = 'waiting'`)
    if (n >= MAX_WAITING) return res.status(503).json({ error: 'Our team is busy right now. Please send us a message instead.', busy: true })
    const id = uid('hc')
    const token = generateToken()
    const lang = String(req.get('accept-language') || '').slice(0, 2).toLowerCase() || null
    await query(
      `INSERT INTO help_chats (id, token_hash, user_id, name, page, language) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, sha(token), req.auth?.sub || null, name, cleanPage(req.body?.page), lang],
    )
    await query(`INSERT INTO help_chat_messages (id, chat_id, sender, body) VALUES ($1, $2, 'visitor', $3)`, [uid('hm'), id, message])
    tellAdmins(name, message)
    query(`SELECT id FROM users WHERE role = 'admin' AND help_desk_on AND admin_away_at IS NULL`).then(({ rows }) => notifyAdmins(rows.map((r) => r.id), {
      kind: 'admin_help_waiting', title: `${name} is waiting in the help desk`, body: message.slice(0, 200), link: '/admin/help-desk',
    })).catch(() => {})
    prune()
    return res.status(201).json({ id, token })
  } catch (error) {
    console.error('help chat start failed:', error.message)
    return res.status(500).json(json('Could not start the chat.'))
  }
})

router.get('/chats/:id', pollLimiter, requireDb, async (req, res) => {
  try {
    const chat = await visitorChat(req)
    if (!chat) return res.status(404).json(json('Chat not found.'))
    query('UPDATE help_chats SET visitor_seen_at = now() WHERE id = $1', [chat.id]).catch(() => {})
    let agent = null
    if (chat.claimed_by) {
      const { rows } = await query('SELECT name FROM users WHERE id = $1', [chat.claimed_by])
      agent = firstName(rows[0]?.name)
    }
    // The timer counts from when they joined the line, so leaving and coming
    // back doesn't restart it.
    let position = null
    let estimate = null
    if (chat.status === 'waiting') {
      position = await placeInLine(chat)
      estimate = estimateMinutes(await recentWaits(), position)
    }
    return res.json({
      status: chat.status, agent, createdAt: chat.created_at, position, estimateMinutes: estimate,
      // A chat someone on the team answered can be rated once it ends (#1141).
      canRate: chat.status === 'closed' && Boolean(chat.first_reply_at) && !chat.rated_at,
      rated: Boolean(chat.rated_at),
      messages: await messagesAfter(chat.id, req.query.after),
    })
  } catch (error) {
    console.error('help chat read failed:', error.message)
    return res.status(500).json(json('Could not load the chat.'))
  }
})

router.post('/chats/:id/messages', sendLimiter, requireDb, async (req, res) => {
  try {
    const chat = await visitorChat(req)
    if (!chat) return res.status(404).json(json('Chat not found.'))
    if (chat.status === 'closed') return res.status(409).json({ error: 'This chat has ended.', closed: true })
    const msg = await readMessage(req, chat.id)
    if (msg.error) return res.status(400).json(json(msg.error))
    const id = await insertMessage(chat.id, 'visitor', null, msg)
    await query('UPDATE help_chats SET updated_at = now(), visitor_seen_at = now() WHERE id = $1', [chat.id])
    return res.status(201).json({ id })
  } catch (error) {
    console.error('help chat send failed:', error.message)
    return res.status(500).json(json('Could not send the message.'))
  }
})

router.get('/chats/:id/images/:messageId', pollLimiter, requireDb, async (req, res) => {
  try {
    const chat = await visitorChat(req)
    if (!chat) return res.status(404).json(json('Chat not found.'))
    return await sendImage(res, chat.id, String(req.params.messageId))
  } catch (error) {
    console.error('help chat picture failed:', error.message)
    return res.status(500).json(json('Could not load the picture.'))
  }
})

// The visitor rates an ended chat, once (#1141): 1 = good, -1 = not good.
router.post('/chats/:id/rating', sendLimiter, requireDb, async (req, res) => {
  try {
    const chat = await visitorChat(req)
    if (!chat) return res.status(404).json(json('Chat not found.'))
    const rating = req.body?.rating === 'up' ? 1 : req.body?.rating === 'down' ? -1 : 0
    if (!rating) return res.status(400).json(json('Pick 👍 or 👎.'))
    const comment = cleanText(req.body?.comment, 500) || null
    const { rowCount } = await query(
      `UPDATE help_chats SET rating = $2, rating_comment = $3, rated_at = now()
        WHERE id = $1 AND status = 'closed' AND first_reply_at IS NOT NULL AND rated_at IS NULL`,
      [chat.id, rating, comment],
    )
    if (!rowCount) return res.status(409).json(json('This chat can’t be rated.'))
    return res.json({ ok: true })
  } catch (error) {
    console.error('help chat rating failed:', error.message)
    return res.status(500).json(json('Could not save your rating.'))
  }
})

router.post('/chats/:id/end', sendLimiter, requireDb, async (req, res) => {
  try {
    const chat = await visitorChat(req)
    if (!chat) return res.status(404).json(json('Chat not found.'))
    if (chat.status !== 'closed') {
      await query(`UPDATE help_chats SET status = 'closed', closed_at = now(), updated_at = now() WHERE id = $1`, [chat.id])
      await query(`INSERT INTO help_chat_messages (id, chat_id, sender, body) VALUES ($1, $2, 'system', 'ended_by_visitor')`, [uid('hm'), chat.id])
    }
    return res.json({ ok: true })
  } catch (error) {
    console.error('help chat end failed:', error.message)
    return res.status(500).json(json('Could not end the chat.'))
  }
})

// ── Admin ───────────────────────────────────────────────────────────────

const admin = [pollLimiter, requireDb, requireAuth('admin')]

// Waiting chats, and open ones whose last word is the visitor's.
const NEEDS_REPLY_SQL = `c.status <> 'closed' AND (
  SELECT m.sender FROM help_chat_messages m WHERE m.chat_id = c.id AND m.sender <> 'note' ORDER BY m.created_at DESC, m.id DESC LIMIT 1) = 'visitor'`

// Who sees what (#1132). The main admin sees every chat in full, so nothing
// the team writes can be hidden from them, and no one can delete a chat. Any
// other admin sees only the line (waiting chats, so they can take the next
// person) and their own chats: once a chat is transferred away, it's gone
// from their list.
const isMain = async (req) => (await adminAccess(req.auth.sub)).isMain
const MINE_SQL = (p) => `(c.status = 'waiting' OR c.claimed_by = ${p})`

async function canRead(req, chatId) {
  if (await isMain(req)) return true
  const { rows } = await query(`SELECT 1 FROM help_chats c WHERE c.id = $1 AND ${MINE_SQL('$2')}`, [chatId, req.auth.sub])
  return Boolean(rows[0])
}

// A co-admin helps one person at a time; the main admin isn't limited.
async function busyElsewhere(adminId, chatId) {
  const { rows } = await query(`SELECT 1 FROM help_chats WHERE claimed_by = $1 AND status = 'open' AND id <> $2 LIMIT 1`, [adminId, chatId])
  return Boolean(rows[0])
}

const systemMessage = (chatId, adminId, body) =>
  query(`INSERT INTO help_chat_messages (id, chat_id, sender, admin_id, body) VALUES ($1, $2, 'system', $3, $4)`, [uid('hm'), chatId, adminId, body])

// An admin who is switched on checks in while their panel is open (#1141);
// written at most every 20 s. Returns whether they're on.
async function checkIn(adminId) {
  const { rows: [r] } = await query(
    `UPDATE users SET help_desk_seen_at = now()
      WHERE id = $1 AND help_desk_on AND (help_desk_seen_at IS NULL OR help_desk_seen_at < now() - interval '20 seconds')
      RETURNING true AS on`,
    [adminId],
  )
  if (r) return true
  const { rows: [u] } = await query('SELECT help_desk_on FROM users WHERE id = $1', [adminId])
  return Boolean(u?.help_desk_on)
}

// "I'm on" / "I'm off" (#1141).
router.put('/admin/me/on', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const on = req.body?.on === true
    // Turning on means they're back (#1236): away mode ends.
    await query(
      `UPDATE users SET help_desk_on = $2, help_desk_seen_at = CASE WHEN $2 THEN now() ELSE help_desk_seen_at END,
              admin_away_at = CASE WHEN $2 THEN NULL ELSE admin_away_at END, admin_away_note = CASE WHEN $2 THEN NULL ELSE admin_away_note END
        WHERE id = $1`,
      [req.auth.sub, on],
    )
    helperCache = null
    return res.json({ on })
  } catch (error) {
    console.error('help desk on/off failed:', error.message)
    return res.status(500).json(json('Could not update.'))
  }
})

router.get('/admin/count', ...admin, async (req, res) => {
  try {
    const main = await isMain(req)
    const on = await checkIn(req.auth.sub)
    const { rows: [r] } = await query(
      `SELECT COUNT(*) FILTER (WHERE ${NEEDS_REPLY_SQL} AND (c.status = 'waiting' OR $1 OR c.claimed_by = $2))::int AS needs_reply,
              COUNT(*) FILTER (WHERE c.status = 'waiting')::int AS waiting,
              MAX(c.created_at) FILTER (WHERE c.status = 'waiting') AS newest_waiting
         FROM help_chats c WHERE c.status <> 'closed'`,
      [main, req.auth.sub],
    )
    return res.json({ needsReply: r.needs_reply, waiting: r.waiting, newestWaiting: r.newest_waiting, on })
  } catch (error) {
    console.error('help desk count failed:', error.message)
    return res.status(500).json(json('Could not load the help desk.'))
  }
})

// ?q= searches names (main admin's full history).
router.get('/admin/chats', ...admin, async (req, res) => {
  try {
    const main = await isMain(req)
    const on = await checkIn(req.auth.sub)
    const q = String(req.query.q || '').trim().slice(0, 80)
    const params = [req.auth.sub]
    let where = main ? `(c.status <> 'closed' OR c.closed_at > now() - interval '14 days' OR $2 <> '')` : MINE_SQL('$1')
    if (main) params.push(q)
    if (q) { params.push(`%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`); where += ` AND c.name ILIKE $${params.length}` }
    const { rows } = await query(
      `SELECT c.id, c.name, c.page, c.language, c.status, c.claimed_by, u.name AS claimed_name, c.user_id, a.role AS user_role,
              c.claimed_by = $1 AS mine, c.created_at, c.updated_at, c.closed_at, c.first_reply_at, c.rating, c.rating_comment,
              c.visitor_seen_at > now() - interval '30 seconds' AS online,
              (SELECT CASE WHEN m.body = '' THEN '[picture]' ELSE m.body END FROM help_chat_messages m WHERE m.chat_id = c.id AND m.sender NOT IN ('system', 'note') ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_body,
              ${NEEDS_REPLY_SQL} AS needs_reply
         FROM help_chats c
         LEFT JOIN users u ON u.id = c.claimed_by
         LEFT JOIN users a ON a.id = c.user_id
        WHERE ${where}
        ORDER BY (c.status = 'closed'), (c.status = 'waiting') DESC, c.updated_at DESC
        LIMIT 200`,
      params,
    )
    // People this admin helped today (Chicago day): chats they took, were
// handed or wrote in.
    const { rows: [h] } = await query(
      `SELECT COUNT(DISTINCT chat_id)::int AS n FROM help_chat_messages
        WHERE admin_id = $1 AND (sender = 'admin' OR (sender = 'system' AND body IN ('joined', 'transferred')))
          AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Chicago') AT TIME ZONE 'America/Chicago')`,
      [req.auth.sub],
    )
    return res.json({ chats: rows, isMain: main, helpedToday: h.n, on })
  } catch (error) {
    console.error('help desk list failed:', error.message)
    return res.status(500).json(json('Could not load the help desk.'))
  }
})

// What a helper is typing, for the main admin to watch live (#1139). Kept in
// memory only, for 30 seconds after the last keystroke, and never saved.
const DRAFT_MS = 30 * 1000
const MAX_DRAFT = 1000
const drafts = new Map() // chatId → { adminId, name, text, at }
const draftLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: json('Too many requests. Please try again later.') })

function liveDraft(chatId) {
  const d = drafts.get(chatId)
  if (!d) return null
  if (Date.now() - d.at > DRAFT_MS) { drafts.delete(chatId); return null }
  return { name: d.name, text: d.text, at: new Date(d.at).toISOString() }
}

router.put('/admin/chats/:id/draft', draftLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const chatId = String(req.params.id)
    const text = String(req.body?.text || '').slice(0, MAX_DRAFT)
    // Only the helper of an open chat; nobody watches the main admin's own drafts.
    const { rows: [c] } = await query(
      `SELECT c.claimed_by, u.name FROM help_chats c JOIN users u ON u.id = c.claimed_by WHERE c.id = $1 AND c.status = 'open'`,
      [chatId],
    )
    if (!c || c.claimed_by !== req.auth.sub) { drafts.delete(chatId); return res.json({ ok: true }) }
    if (!text.trim()) drafts.delete(chatId)
    else drafts.set(chatId, { adminId: req.auth.sub, name: firstName(c.name), text, at: Date.now() })
    if (drafts.size > 500) for (const [k, d] of drafts) if (Date.now() - d.at > DRAFT_MS) drafts.delete(k)
    return res.json({ ok: true })
  } catch (error) {
    console.error('help desk draft failed:', error.message)
    return res.status(500).json(json('Could not update.'))
  }
})

router.get('/admin/chats/:id/messages', ...admin, async (req, res) => {
  try {
    const chatId = String(req.params.id)
    if (!(await canRead(req, chatId))) return res.status(404).json(json('Chat not found.'))
    const { rows } = await query(
      `SELECT c.status, c.claimed_by, c.visitor_seen_at > now() - interval '30 seconds' AS online FROM help_chats c WHERE c.id = $1`,
      [chatId],
    )
    if (!rows[0]) return res.status(404).json(json('Chat not found.'))
    const main = await isMain(req)
    const draft = main && rows[0].status === 'open' ? liveDraft(chatId) : null
    return res.json({
      status: rows[0].status, claimedBy: rows[0].claimed_by, online: rows[0].online,
      draft: draft && drafts.get(chatId)?.adminId !== req.auth.sub ? draft : null,
      messages: await messagesAfter(chatId, req.query.after, { team: true }),
    })
  } catch (error) {
    console.error('help desk read failed:', error.message)
    return res.status(500).json(json('Could not load the chat.'))
  }
})

// Replying to a waiting chat joins it. A chat someone else is helping is
// theirs until they transfer it (the main admin can still step in).
// Take a waiting person (#1134): the first admin to press it gets them, in
// one conditional UPDATE, so two admins can't both take the same person.
router.post('/admin/chats/:id/take', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const chatId = String(req.params.id)
    const me = req.auth.sub
    if (!(await isMain(req)) && await busyElsewhere(me, chatId)) {
      return res.status(409).json(json('You’re already helping someone. End or transfer that chat first.'))
    }
    const { rows } = await query(
      `UPDATE help_chats SET status = 'open', claimed_by = $2, first_reply_at = COALESCE(first_reply_at, now()), updated_at = now()
        WHERE id = $1 AND status = 'waiting' AND claimed_by IS NULL RETURNING id`,
      [chatId, me],
    )
    if (!rows[0]) return res.status(409).json(json('Someone else already took this person.'))
    await systemMessage(chatId, me, 'joined')
    return res.json({ ok: true })
  } catch (error) {
    console.error('help desk take failed:', error.message)
    return res.status(500).json(json('Could not take the chat.'))
  }
})

router.post('/admin/chats/:id/messages', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const chatId = String(req.params.id)
    const me = req.auth.sub
    const main = await isMain(req)
    const { rows: [chat] } = await query(
      `SELECT c.status, c.claimed_by, u.name AS claimed_name FROM help_chats c LEFT JOIN users u ON u.id = c.claimed_by WHERE c.id = $1`,
      [chatId],
    )
    if (!chat) return res.status(404).json(json('Chat not found.'))
    if (chat.status === 'closed') return res.status(409).json(json('This chat has ended.'))
    if (chat.claimed_by && chat.claimed_by !== me && !main) {
      return res.status(403).json(json(`${firstName(chat.claimed_name) || 'Another admin'} is helping this person. Ask them to transfer the chat to you.`))
    }
    if (!chat.claimed_by && !main && await busyElsewhere(me, chatId)) {
      return res.status(409).json(json('You’re already helping someone. End or transfer that chat first.'))
    }
    const msg = await readMessage(req, chatId)
    if (msg.error) return res.status(400).json(json(msg.error))
    const { rows } = await query(
      `UPDATE help_chats SET status = 'open', claimed_by = COALESCE(claimed_by, $2), first_reply_at = COALESCE(first_reply_at, now()), updated_at = now()
        WHERE id = $1 AND status <> 'closed' AND (claimed_by IS NULL OR claimed_by = $2 OR $3)
        RETURNING id, (xmax = 0) AS fresh`,
      [chatId, me, main],
    )
    if (!rows[0]) return res.status(409).json(json('Someone else just joined this chat.'))
    if (!chat.claimed_by) await systemMessage(chatId, me, 'joined')
    const id = await insertMessage(chatId, 'admin', me, msg)
    drafts.delete(chatId)
    return res.status(201).json({ id })
  } catch (error) {
    console.error('help desk reply failed:', error.message)
    return res.status(500).json(json('Could not send the message.'))
  }
})

// Hand a chat to another admin, or back to the line ({ to: null }). The admin
// helping it, or the main admin, may do this.
router.post('/admin/chats/:id/transfer', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const chatId = String(req.params.id)
    const me = req.auth.sub
    const main = await isMain(req)
    const to = req.body?.to ? String(req.body.to) : null
    const { rows: [chat] } = await query('SELECT status, claimed_by FROM help_chats WHERE id = $1', [chatId])
    if (!chat) return res.status(404).json(json('Chat not found.'))
    if (chat.status === 'closed') return res.status(409).json(json('This chat has ended.'))
    if (chat.claimed_by !== me && !main) return res.status(403).json(json('Only the admin helping this person (or the main admin) can transfer it.'))
    if (to) {
      if (to === chat.claimed_by) return res.status(400).json(json('They’re already helping this person.'))
      const { rows: [target] } = await query(`SELECT id, email, admin_away_at FROM users WHERE id = $1 AND role = 'admin'`, [to])
      if (!target) return res.status(400).json(json('Pick an admin on the team.'))
      if (target.admin_away_at) return res.status(409).json(json('That admin is away right now. Pick someone else, or put the chat back in line.'))
      if (!(await adminAccess(to)).isMain && await busyElsewhere(to, chatId)) {
        return res.status(409).json(json('That admin is already helping someone. Pick someone else, or put the chat back in line.'))
      }
      await query(`UPDATE help_chats SET claimed_by = $2, status = 'open', updated_at = now() WHERE id = $1 AND status <> 'closed'`, [chatId, to])
      await systemMessage(chatId, to, 'transferred')
    } else {
      await query(`UPDATE help_chats SET claimed_by = NULL, status = 'waiting', updated_at = now() WHERE id = $1 AND status <> 'closed'`, [chatId])
      await systemMessage(chatId, me, 'returned')
    }
    return res.json({ ok: true })
  } catch (error) {
    console.error('help desk transfer failed:', error.message)
    return res.status(500).json(json('Could not transfer the chat.'))
  }
})

// The team, for the transfer menu: who's busy with a chat right now.
router.get('/admin/agents', ...admin, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email,
              (SELECT COUNT(*)::int FROM help_chats c WHERE c.claimed_by = u.id AND c.status = 'open') AS open_chats,
              (u.help_desk_on AND u.help_desk_seen_at > now() - interval '2 minutes') AS online,
              (u.admin_away_at IS NOT NULL) AS away
         FROM users u WHERE u.role = 'admin' AND ${sameSideSql('u', '$1')} ORDER BY u.name`,
      [req.auth.sub],
    )
    return res.json({ agents: rows.map((r) => ({ id: r.id, name: r.name, isMain: isMainAdminEmail(r.email), openChats: r.open_chats, online: Boolean(r.online), away: r.away })) })
  } catch (error) {
    console.error('help desk agents failed:', error.message)
    return res.status(500).json(json('Could not load the team.'))
  }
})

router.get('/admin/chats/:id/images/:messageId', ...admin, async (req, res) => {
  try {
    if (!(await canRead(req, String(req.params.id)))) return res.status(404).json(json('Picture not found.'))
    return await sendImage(res, String(req.params.id), String(req.params.messageId))
  } catch (error) {
    console.error('help desk picture failed:', error.message)
    return res.status(500).json(json('Could not load the picture.'))
  }
})

// The admin helping, or the main admin, can end a chat.
router.post('/admin/chats/:id/end', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const main = await isMain(req)
    const { rows } = await query(
      `UPDATE help_chats SET status = 'closed', closed_at = now(), updated_at = now()
        WHERE id = $1 AND status <> 'closed' AND (claimed_by = $2 OR $3) RETURNING id`,
      [String(req.params.id), req.auth.sub, main],
    )
    if (!rows[0]) return res.status(403).json(json('Only the admin helping this person (or the main admin) can end this chat.'))
    await systemMessage(rows[0].id, req.auth.sub, 'ended_by_team')
    return res.json({ ok: true })
  } catch (error) {
    console.error('help desk end failed:', error.message)
    return res.status(500).json(json('Could not end the chat.'))
  }
})

// Chat hours and the on/off switch: every admin can read them, only the main
// admin can change them.
router.get('/admin/settings', ...admin, async (req, res) => {
  try {
    const settings = await deskSettings()
    return res.json({ settings, takingChats: takingChats(settings, new Date(), await anyHelperOn()), helperOn: await anyHelperOn(), canEdit: await isMain(req) })
  } catch (error) {
    console.error('help desk settings failed:', error.message)
    return res.status(500).json(json('Could not load the help desk settings.'))
  }
})

router.put('/admin/settings', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    if (!(await isMain(req))) return res.status(403).json(json('Only the main admin can change chat hours.'))
    const settings = cleanSettings(req.body)
    await query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('help_desk_settings', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
      [JSON.stringify(settings)],
    )
    settingsCache = null
    return res.json({ settings, takingChats: takingChats(settings, new Date(), await anyHelperOn()), helperOn: await anyHelperOn() })
  } catch (error) {
    console.error('help desk settings save failed:', error.message)
    return res.status(500).json(json('Could not save the help desk settings.'))
  }
})

// A team note in a chat (#1141): only admins see it, never the person being
// helped. The main admin uses it to whisper to a helper; the helper can answer.
router.post('/admin/chats/:id/notes', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const chatId = String(req.params.id)
    const body = cleanText(req.body?.body, MAX_BODY)
    if (!body) return res.status(400).json(json('Type a note.'))
    const main = await isMain(req)
    const { rows: [c] } = await query('SELECT claimed_by FROM help_chats WHERE id = $1', [chatId])
    if (!c || (!main && c.claimed_by !== req.auth.sub)) return res.status(403).json(json('Only the helper of this chat or the main admin can add a note.'))
    const id = uid('hm')
    await query(`INSERT INTO help_chat_messages (id, chat_id, sender, admin_id, body) VALUES ($1, $2, 'note', $3, $4)`, [id, chatId, req.auth.sub, body])
    return res.status(201).json({ id })
  } catch (error) {
    console.error('help desk note failed:', error.message)
    return res.status(500).json(json('Could not add the note.'))
  }
})

// Help desk numbers for the main admin (#1141). Days are Chicago days.
const DAY = `(c.created_at AT TIME ZONE 'America/Chicago')::date`
const MISSED_SQL = `c.first_reply_at IS NULL AND (c.status = 'closed' OR c.visitor_seen_at < now() - interval '10 minutes')`
router.get('/admin/stats', ...admin, async (req, res) => {
  try {
    if (!(await isMain(req))) return res.status(403).json(json('Only the main admin can see help desk numbers.'))
    const days = req.query.days === '30' ? 30 : 7
    const since = `now() - interval '${days} days'`
    const { rows: [t] } = await query(
      `SELECT COUNT(*)::int AS started,
              COUNT(*) FILTER (WHERE c.first_reply_at IS NOT NULL)::int AS taken,
              COUNT(*) FILTER (WHERE ${MISSED_SQL})::int AS missed,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (c.first_reply_at - c.created_at)) / 60)
                FILTER (WHERE c.first_reply_at IS NOT NULL) AS median_wait,
              COUNT(*) FILTER (WHERE c.rating = 1)::int AS up,
              COUNT(*) FILTER (WHERE c.rating = -1)::int AS down
         FROM help_chats c WHERE c.created_at > ${since}`,
    )
    const { rows: byDay } = await query(
      `SELECT to_char(${DAY}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS started,
              COUNT(*) FILTER (WHERE c.first_reply_at IS NOT NULL)::int AS taken,
              COUNT(*) FILTER (WHERE ${MISSED_SQL})::int AS missed
         FROM help_chats c WHERE c.created_at > ${since} GROUP BY 1 ORDER BY 1`,
    )
    const { rows: byAdmin } = await query(
      `SELECT u.name, COUNT(DISTINCT m.chat_id)::int AS helped,
              (SELECT COUNT(*)::int FROM help_chats c WHERE c.claimed_by = u.id AND c.rating = 1 AND c.created_at > ${since}) AS up,
              (SELECT COUNT(*)::int FROM help_chats c WHERE c.claimed_by = u.id AND c.rating = -1 AND c.created_at > ${since}) AS down
         FROM help_chat_messages m JOIN users u ON u.id = m.admin_id
        WHERE m.created_at > ${since} AND (m.sender = 'admin' OR (m.sender = 'system' AND m.body IN ('joined', 'transferred')))
        GROUP BY u.id, u.name ORDER BY helped DESC`,
    )
    const { rows: comments } = await query(
      `SELECT c.name, c.rating, c.rating_comment AS comment, c.rated_at, u.name AS helper
         FROM help_chats c LEFT JOIN users u ON u.id = c.claimed_by
        WHERE c.rated_at > ${since} AND c.rating_comment IS NOT NULL ORDER BY c.rated_at DESC LIMIT 20`,
    )
    return res.json({
      days,
      totals: { started: t.started, taken: t.taken, missed: t.missed, up: t.up, down: t.down, medianWait: t.median_wait == null ? null : Math.round(Number(t.median_wait) * 10) / 10 },
      byDay, byAdmin, comments,
    })
  } catch (error) {
    console.error('help desk stats failed:', error.message)
    return res.status(500).json(json('Could not load the numbers.'))
  }
})

// What needs someone on the team (#1141), counted for one admin's areas:
// unanswered Inbox messages and bug reports/requests waiting for approval
// (both need the Inbox area), and people in the help line (everyone).
export async function attentionFor(adminId) {
  const { permissions, isMain } = await adminAccess(adminId)
  const inboxArea = permissions.includes('inbox')
  const { rows: [r] } = await query(
    `SELECT (SELECT COUNT(*)::int FROM help_chats WHERE status = 'waiting') AS help_line,
            CASE WHEN $1 THEN (SELECT COUNT(*)::int FROM (
              SELECT DISTINCT ON (thread_id) thread_id, direction, created_at FROM contact_messages ORDER BY thread_id, created_at DESC) t
              LEFT JOIN contact_thread_state st USING (thread_id)
              -- Marked waiting or done after their last message (#1164) isn't waiting on us.
              WHERE t.direction = 'inbound' AND (st.thread_id IS NULL OR st.status = 'open' OR t.created_at > st.updated_at)) END AS inbox,
            CASE WHEN $1 THEN (SELECT COUNT(*)::int FROM feedback_items WHERE status = 'pending') END AS feedback`,
    [inboxArea],
  )
  // Co-admins' requests waiting for the owner's OK (#1166): main admin only.
  const approvals = isMain ? await countWaitingForOwner() : 0
  return { helpLine: r.help_line, inbox: r.inbox, feedback: r.feedback, approvals }
}

router.get('/admin/attention', ...admin, async (req, res) => {
  try {
    const counts = await attentionFor(req.auth.sub)
    const { rows: [u] } = await query('SELECT attention_email_opt_out FROM users WHERE id = $1', [req.auth.sub])
    return res.json({ ...counts, emailMe: !u?.attention_email_opt_out })
  } catch (error) {
    console.error('attention failed:', error.message)
    return res.status(500).json(json('Could not load.'))
  }
})

router.put('/admin/attention/email', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const on = req.body?.on === true
    await query('UPDATE users SET attention_email_opt_out = $2 WHERE id = $1', [req.auth.sub, !on])
    return res.json({ emailMe: on })
  } catch (error) {
    console.error('attention email setting failed:', error.message)
    return res.status(500).json(json('Could not update.'))
  }
})

export function attentionEmail(c, lang = 'en') {
  const site = process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app'
  const lines = []
  if (c.inbox) lines.push([etn(lang, c.inbox, '{n} message waiting for a reply', '{n} messages waiting for a reply'), '/admin/inbox'])
  if (c.feedback) lines.push([etn(lang, c.feedback, '{n} bug report or request to review', '{n} bug reports or requests to review'), '/admin/feedback'])
  if (c.helpLine) lines.push([etn(lang, c.helpLine, '{n} person waiting in the help line', '{n} people waiting in the help line'), '/admin/help-desk'])
  if (c.approvals) lines.push([etn(lang, c.approvals, '{n} co-admin request waiting for your OK', '{n} co-admin requests waiting for your OK'), '/admin'])
  // Tasks (#1267): each one due today or overdue, by name.
  for (const t of c.tasks || []) lines.push([et(lang, t.dueOn < c.today ? 'Task (overdue): {title}' : 'Task due today: {title}', { title: t.title }), '/admin/tasks'])
  const total = (c.inbox || 0) + (c.feedback || 0) + (c.helpLine || 0) + (c.approvals || 0) + (c.tasks?.length || 0)
  return {
    subject: etn(lang, total, 'VolunTrack: {n} thing needs you today', 'VolunTrack: {n} things need you today'),
    html: `<p>${et(lang, 'Good morning! Here’s what’s waiting in the VolunTrack admin panel:')}</p><ul>${
      lines.map(([text, path]) => `<li><a href="${escapeHtml(site + path)}">${escapeHtml(text)}</a></li>`).join('')
    }</ul><p style="color:#666;font-size:13px">${et(lang, 'You get this each morning when something is waiting. Turn it off on the admin panel’s “Needs attention” bar.')}</p>${emailFooterHtml(lang)}`,
  }
}

// POST /api/help-desk/internal/attention-email { dryRun? } (x-cron-key), from
// .github/workflows/admin-attention-email.yml (#1141): each admin with
// something waiting in their areas gets one email; nothing on a quiet day.
// Claimed once per Chicago day in site_settings, so a re-run sends nothing.
const ATTENTION_KEY = 'admin_attention_emailed_on'
router.post('/internal/attention-email', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  const dryRun = req.body?.dryRun === true
  try {
    const { rows: admins } = await query(
      `SELECT id, email, language FROM users WHERE role = 'admin' AND NOT attention_email_opt_out AND email NOT ILIKE '%@test.com'`,
    )
    const plan = []
    for (const a of admins) {
      const c = { ...(await attentionFor(a.id)), tasks: await tasksDueFor(a.id), today: (await query(`SELECT to_char((now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS d`)).rows[0].d }
      if ((c.inbox || 0) + (c.feedback || 0) + (c.helpLine || 0) + (c.approvals || 0) + c.tasks.length > 0) plan.push({ a, c })
    }
    if (dryRun || !plan.length) return res.json({ ok: true, dryRun, admins: admins.length, toEmail: plan.length, sent: 0 })
    const { rows: [{ today }] } = await query(`SELECT to_char((now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS today`)
    const claim = await query(
      `INSERT INTO site_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now() WHERE site_settings.value <> $2`,
      [ATTENTION_KEY, today],
    )
    if (!claim.rowCount) return res.json({ ok: true, sent: 0, reason: 'already sent today' })
    let sent = 0
    for (const { a, c } of plan) {
      const r = await sendEmail({ to: a.email, ...attentionEmail(c, emailLang(a.language)) }).catch((e) => { console.error('attention email failed:', e.message); return null })
      if (r?.sent) sent += 1
    }
    // Nothing went out (no email provider?): give the day back for a re-run.
    if (!sent) await query('DELETE FROM site_settings WHERE key = $1 AND value = $2', [ATTENTION_KEY, today]).catch(() => {})
    return res.json({ ok: true, admins: admins.length, toEmail: plan.length, sent })
  } catch (error) {
    console.error('attention email run failed:', error.message)
    return res.status(500).json({ error: 'Could not send the attention emails.' })
  }
})

// The person in a chat, for the side panel (#1158): their account when they
// were signed in, else the account that uses the email they typed (flagged,
// since anyone can type an email), plus the admins' notes about it.
async function chatPerson(chatId) {
  const { rows: [c] } = await query('SELECT user_id, email FROM help_chats WHERE id = $1', [chatId])
  if (!c) return null
  if (c.user_id) return { userId: c.user_id, matchedBy: 'account' }
  const email = String(c.email || '').trim().toLowerCase()
  if (!email) return { userId: null, matchedBy: null }
  const { rows: [u] } = await query('SELECT id FROM users WHERE LOWER(email) = $1', [email])
  return { userId: u?.id || null, matchedBy: u ? 'email' : null }
}

router.get('/admin/chats/:id/person', ...admin, async (req, res) => {
  try {
    const chatId = String(req.params.id)
    if (!(await canRead(req, chatId))) return res.status(404).json(json('Chat not found.'))
    const found = await chatPerson(chatId)
    if (!found?.userId) return res.json({ person: null, matchedBy: null, notes: [] })
    const person = await accountSummary(found.userId)
    if (!person) return res.json({ person: null, matchedBy: null, notes: [] })
    // No student data for a support agent without it (#1833).
    if (!(await canSeeStudentData(req.auth.sub, person.id))) {
      return res.json({ person: withoutStudentData(person), matchedBy: found.matchedBy, notes: [], notesHidden: true, me: req.auth.sub, isMain: await isMain(req) })
    }
    return res.json({ person, matchedBy: found.matchedBy, notes: await listNotes(person.id), me: req.auth.sub, isMain: await isMain(req) })
  } catch (error) {
    console.error('help desk person failed:', error.message)
    return res.status(500).json(json('Could not load their account.'))
  }
})

router.post('/admin/chats/:id/person/notes', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const chatId = String(req.params.id)
    if (!(await canRead(req, chatId))) return res.status(404).json(json('Chat not found.'))
    const found = await chatPerson(chatId)
    if (!found?.userId) return res.status(400).json(json('This person has no account to add a note to.'))
    if (!(await canSeeStudentData(req.auth.sub, found.userId))) return res.status(403).json(json('Notes about a student need the Student data area.'))
    const out = await addNote(found.userId, req.auth.sub, req.body?.body)
    if (out.error) return res.status(400).json(json(out.error))
    return res.status(201).json({ ok: true, notes: await listNotes(found.userId) })
  } catch (error) {
    console.error('help desk person note failed:', error.message)
    return res.status(500).json(json('Could not save the note.'))
  }
})

router.delete('/admin/chats/:id/person/notes/:noteId', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const chatId = String(req.params.id)
    if (!(await canRead(req, chatId))) return res.status(404).json(json('Chat not found.'))
    const found = await chatPerson(chatId)
    if (!found?.userId) return res.status(404).json(json('Note not found.'))
    if (!(await canSeeStudentData(req.auth.sub, found.userId))) return res.status(403).json(json('Notes about a student need the Student data area.'))
    const ok = await deleteNote(found.userId, req.params.noteId, req.auth.sub, await isMain(req))
    if (!ok) return res.status(404).json(json('You can delete only your own notes.'))
    return res.json({ ok: true, notes: await listNotes(found.userId) })
  } catch (error) {
    console.error('help desk person note delete failed:', error.message)
    return res.status(500).json(json('Could not delete the note.'))
  }
})

// Help answers: what the assistant learned from the team (school_id NULL),
// and each school's own (#1178). Saved from a chat or taught by hand.
const answerFields = (body) => {
  const question = cleanText(body?.question, MAX_QUESTION)
  const answer = cleanText(body?.answer, MAX_ANSWER)
  if (!question) return { error: `Write the question (up to ${MAX_QUESTION} characters).` }
  if (!answer) return { error: `Write the answer (up to ${MAX_ANSWER} characters).` }
  return { question, answer }
}

async function listAnswers(schoolId) {
  const { rows } = await query(
    `SELECT h.id, h.question, h.answer, h.chat_id, h.created_at, h.updated_at, u.name AS created_by_name
       FROM help_answers h LEFT JOIN users u ON u.id = h.created_by
      WHERE h.school_id IS NOT DISTINCT FROM $1
      ORDER BY h.created_at DESC LIMIT $2`,
    [schoolId, schoolId ? MAX_SCHOOL_ANSWERS : MAX_ANSWERS],
  )
  return rows
}

async function addAnswer(req, res, schoolId) {
  const f = answerFields(req.body)
  if (f.error) return res.status(400).json(json(f.error))
  const max = schoolId ? MAX_SCHOOL_ANSWERS : MAX_ANSWERS
  try {
    const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM help_answers WHERE school_id IS NOT DISTINCT FROM $1', [schoolId])
    if (n >= max) return res.status(400).json(json(`There are already ${max} help answers. Delete one first.`))
    const chatId = !schoolId && req.body?.chatId ? String(req.body.chatId).slice(0, 80) : null
    const id = uid('ha')
    await query(
      `INSERT INTO help_answers (id, question, answer, chat_id, created_by, school_id)
       VALUES ($1, $2, $3, (SELECT id FROM help_chats WHERE id = $4), $5, $6)`,
      [id, f.question, f.answer, chatId, req.auth.sub, schoolId],
    )
    return res.status(201).json({ id })
  } catch (error) {
    console.error('help answer save failed:', error.message)
    return res.status(500).json(json('Could not save the help answer.'))
  }
}

async function editAnswer(req, res, schoolId) {
  const f = answerFields(req.body)
  if (f.error) return res.status(400).json(json(f.error))
  try {
    const r = await query(
      `UPDATE help_answers SET question = $2, answer = $3, updated_at = now()
        WHERE id = $1 AND school_id IS NOT DISTINCT FROM $4`,
      [String(req.params.id), f.question, f.answer, schoolId],
    )
    if (!r.rowCount) return res.status(404).json(json('Help answer not found.'))
    return res.json({ ok: true })
  } catch (error) {
    console.error('help answer edit failed:', error.message)
    return res.status(500).json(json('Could not save the help answer.'))
  }
}

async function removeAnswer(req, res, schoolId) {
  try {
    await query('DELETE FROM help_answers WHERE id = $1 AND school_id IS NOT DISTINCT FROM $2', [String(req.params.id), schoolId])
    return res.json({ ok: true })
  } catch (error) {
    console.error('help answer delete failed:', error.message)
    return res.status(500).json(json('Could not delete the help answer.'))
  }
}

router.get('/admin/answers', ...admin, async (_req, res) => {
  try {
    return res.json({ answers: await listAnswers(null) })
  } catch (error) {
    console.error('help answers list failed:', error.message)
    return res.status(500).json(json('Could not load help answers.'))
  }
})
router.post('/admin/answers', sendLimiter, requireDb, requireAuth('admin'), (req, res) => addAnswer(req, res, null))
router.put('/admin/answers/:id', sendLimiter, requireDb, requireAuth('admin'), (req, res) => editAnswer(req, res, null))
router.delete('/admin/answers/:id', sendLimiter, requireDb, requireAuth('admin'), (req, res) => removeAnswer(req, res, null))

// A school teaching its own students' help assistant (#1178).
const schoolOnly = requireAuth('school', 'school_staff')
async function schoolOf(req, res) {
  const { rows: [me] } = await query('SELECT school_id FROM users WHERE id = $1', [req.auth.sub])
  if (!me?.school_id) { res.status(404).json(json('School not found.')); return null }
  return me.school_id
}
router.get('/school/answers', pollLimiter, requireDb, schoolOnly, async (req, res) => {
  try {
    const schoolId = await schoolOf(req, res)
    if (!schoolId) return undefined
    return res.json({ answers: await listAnswers(schoolId), max: MAX_SCHOOL_ANSWERS })
  } catch (error) {
    console.error('school help answers list failed:', error.message)
    return res.status(500).json(json('Could not load help answers.'))
  }
})
router.post('/school/answers', sendLimiter, requireDb, schoolOnly, async (req, res) => {
  const schoolId = await schoolOf(req, res).catch(() => null)
  return schoolId ? addAnswer(req, res, schoolId) : (res.headersSent ? undefined : res.status(500).json(json('Could not save the help answer.')))
})
router.put('/school/answers/:id', sendLimiter, requireDb, schoolOnly, async (req, res) => {
  const schoolId = await schoolOf(req, res).catch(() => null)
  return schoolId ? editAnswer(req, res, schoolId) : (res.headersSent ? undefined : res.status(500).json(json('Could not save the help answer.')))
})
router.delete('/school/answers/:id', sendLimiter, requireDb, schoolOnly, async (req, res) => {
  const schoolId = await schoolOf(req, res).catch(() => null)
  return schoolId ? removeAnswer(req, res, schoolId) : (res.headersSent ? undefined : res.status(500).json(json('Could not delete the help answer.')))
})

export default router
