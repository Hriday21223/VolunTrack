import express from 'express'
import rateLimit from 'express-rate-limit'
import { createHash } from 'crypto'
import { query, hasDatabase } from '../db.js'
import { uid, generateToken } from '../ids.js'
import { requireAuth } from '../auth.js'
import { verifyTurnstile } from '../turnstile.js'
import { perPersonKey } from '../rateKey.js'
import { emailMainAdmin } from '../adminPermissions.js'
import { escapeHtml } from '../html.js'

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
const pollLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 400, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: json('Too many requests. Please try again later.') })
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
const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
}
export function parseImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || ''))
  if (!m) return null
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length < 12 || buf.length > MAX_IMAGE_BYTES || !MAGIC[m[1]](buf)) return null
  return { buf, type: m[1] }
}

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || null

function shapeMessage(m) {
  return { id: m.id, sender: m.sender, body: m.body, image: Boolean(m.has_image), at: m.created_at, name: m.sender === 'admin' ? firstName(m.admin_name) : null }
}

async function messagesAfter(chatId, after) {
  const since = after && !Number.isNaN(Date.parse(after)) ? new Date(after) : new Date(0)
  const { rows } = await query(
    `SELECT m.id, m.sender, m.body, m.image_type IS NOT NULL AS has_image, m.created_at, u.name AS admin_name
       FROM help_chat_messages m LEFT JOIN users u ON u.id = m.admin_id
      WHERE m.chat_id = $1 AND m.created_at > $2
      ORDER BY m.created_at, m.id LIMIT 300`,
    [chatId, since],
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
  const link = `${process.env.FRONTEND_URL || ''}/admin/helpdesk`
  emailMainAdmin(
    'Someone is waiting in the VolunTrack help desk',
    `<p><strong>${escapeHtml(name)}</strong> asked to talk to a person:</p><blockquote>${escapeHtml(first.slice(0, 300))}</blockquote><p><a href="${escapeHtml(link)}">Open the help desk</a></p>`,
  ).catch(() => {})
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

// ── Public ──────────────────────────────────────────────────────────────

// Answers the team saved, for the help assistant.
router.get('/answers', pollLimiter, requireDb, async (_req, res) => {
  try {
    const { rows } = await query('SELECT question, answer FROM help_answers ORDER BY created_at DESC LIMIT $1', [MAX_ANSWERS])
    res.set('Cache-Control', 'public, max-age=60')
    return res.json({ answers: rows.map((r) => ({ q: r.question, a: r.answer })) })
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
    return res.json({ status: chat.status, agent, messages: await messagesAfter(chat.id, req.query.after) })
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
  SELECT m.sender FROM help_chat_messages m WHERE m.chat_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) = 'visitor'`

router.get('/admin/count', ...admin, async (_req, res) => {
  try {
    const { rows: [r] } = await query(`SELECT COUNT(*) FILTER (WHERE ${NEEDS_REPLY_SQL})::int AS needs_reply FROM help_chats c WHERE c.status <> 'closed'`)
    return res.json({ needsReply: r.needs_reply })
  } catch (error) {
    console.error('help desk count failed:', error.message)
    return res.status(500).json(json('Could not load the help desk.'))
  }
})

router.get('/admin/chats', ...admin, async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT c.id, c.name, c.page, c.language, c.status, c.claimed_by, u.name AS claimed_name, c.user_id, a.role AS user_role,
              c.created_at, c.updated_at, c.closed_at, c.visitor_seen_at > now() - interval '30 seconds' AS online,
              (SELECT CASE WHEN m.body = '' THEN '[picture]' ELSE m.body END FROM help_chat_messages m WHERE m.chat_id = c.id AND m.sender <> 'system' ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_body,
              ${NEEDS_REPLY_SQL} AS needs_reply
         FROM help_chats c
         LEFT JOIN users u ON u.id = c.claimed_by
         LEFT JOIN users a ON a.id = c.user_id
        WHERE c.status <> 'closed' OR c.closed_at > now() - interval '14 days'
        ORDER BY (c.status = 'closed'), c.updated_at DESC
        LIMIT 100`,
    )
    return res.json({ chats: rows })
  } catch (error) {
    console.error('help desk list failed:', error.message)
    return res.status(500).json(json('Could not load the help desk.'))
  }
})

router.get('/admin/chats/:id/messages', ...admin, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT c.status, c.visitor_seen_at > now() - interval '30 seconds' AS online FROM help_chats c WHERE c.id = $1`,
      [String(req.params.id)],
    )
    if (!rows[0]) return res.status(404).json(json('Chat not found.'))
    return res.json({ status: rows[0].status, online: rows[0].online, messages: await messagesAfter(String(req.params.id), req.query.after) })
  } catch (error) {
    console.error('help desk read failed:', error.message)
    return res.status(500).json(json('Could not load the chat.'))
  }
})

// Replying joins a waiting chat (the visitor then sees who they're talking to).
router.post('/admin/chats/:id/messages', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const msg = await readMessage(req, String(req.params.id))
    if (msg.error) return res.status(400).json(json(msg.error))
    const { rows } = await query(
      `UPDATE help_chats SET status = 'open', claimed_by = COALESCE(claimed_by, $2), updated_at = now()
        WHERE id = $1 AND status <> 'closed' RETURNING id`,
      [String(req.params.id), req.auth.sub],
    )
    if (!rows[0]) return res.status(409).json(json('This chat has ended.'))
    const id = await insertMessage(rows[0].id, 'admin', req.auth.sub, msg)
    return res.status(201).json({ id })
  } catch (error) {
    console.error('help desk reply failed:', error.message)
    return res.status(500).json(json('Could not send the message.'))
  }
})

router.get('/admin/chats/:id/images/:messageId', ...admin, async (req, res) => {
  try {
    return await sendImage(res, String(req.params.id), String(req.params.messageId))
  } catch (error) {
    console.error('help desk picture failed:', error.message)
    return res.status(500).json(json('Could not load the picture.'))
  }
})

router.post('/admin/chats/:id/end', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE help_chats SET status = 'closed', closed_at = now(), updated_at = now() WHERE id = $1 AND status <> 'closed' RETURNING id`,
      [String(req.params.id)],
    )
    if (rows[0]) await query(`INSERT INTO help_chat_messages (id, chat_id, sender, admin_id, body) VALUES ($1, $2, 'system', $3, 'ended_by_team')`, [uid('hm'), rows[0].id, req.auth.sub])
    return res.json({ ok: true })
  } catch (error) {
    console.error('help desk end failed:', error.message)
    return res.status(500).json(json('Could not end the chat.'))
  }
})

// Help answers: what the assistant learned from the team.
router.get('/admin/answers', ...admin, async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT h.id, h.question, h.answer, h.chat_id, h.created_at, u.name AS created_by_name
         FROM help_answers h LEFT JOIN users u ON u.id = h.created_by ORDER BY h.created_at DESC LIMIT $1`,
      [MAX_ANSWERS],
    )
    return res.json({ answers: rows })
  } catch (error) {
    console.error('help answers list failed:', error.message)
    return res.status(500).json(json('Could not load help answers.'))
  }
})

router.post('/admin/answers', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const question = cleanText(req.body?.question, MAX_QUESTION)
  const answer = cleanText(req.body?.answer, MAX_ANSWER)
  if (!question) return res.status(400).json(json(`Write the question (up to ${MAX_QUESTION} characters).`))
  if (!answer) return res.status(400).json(json(`Write the answer (up to ${MAX_ANSWER} characters).`))
  try {
    const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM help_answers')
    if (n >= MAX_ANSWERS) return res.status(400).json(json(`There are already ${MAX_ANSWERS} help answers. Delete one first.`))
    const chatId = req.body?.chatId ? String(req.body.chatId).slice(0, 80) : null
    const id = uid('ha')
    await query(
      `INSERT INTO help_answers (id, question, answer, chat_id, created_by)
       VALUES ($1, $2, $3, (SELECT id FROM help_chats WHERE id = $4), $5)`,
      [id, question, answer, chatId, req.auth.sub],
    )
    return res.status(201).json({ id })
  } catch (error) {
    console.error('help answer save failed:', error.message)
    return res.status(500).json(json('Could not save the help answer.'))
  }
})

router.delete('/admin/answers/:id', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    await query('DELETE FROM help_answers WHERE id = $1', [String(req.params.id)])
    return res.json({ ok: true })
  } catch (error) {
    console.error('help answer delete failed:', error.message)
    return res.status(500).json(json('Could not delete the help answer.'))
  }
})

export default router
