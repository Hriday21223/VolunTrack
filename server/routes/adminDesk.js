import express from 'express'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { EFFECTIVE_STATUS_SQL } from './contact.js'
import { noteRecent, recentFor } from '../adminRecent.js'

// Each admin's own desk (#1236), for every admin whatever their areas (no
// RULES entry): My work (what's waiting on me), away mode, and the team's
// handover note. Everything is kept on the server, never on the device.
const router = express.Router()

const limiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
const admin = [limiter, requireDb, requireAuth('admin')]

export const NOTE_KEY = 'admin_handover_note'
export const MAX_NOTE = 1000
export const MAX_AWAY_NOTE = 200

async function readNote() {
  const { rows: [r] } = await query('SELECT value FROM site_settings WHERE key = $1', [NOTE_KEY])
  if (!r) return { text: '', by: null, at: null }
  try {
    const v = JSON.parse(r.value)
    return { text: String(v.text || ''), by: v.by || null, at: v.at || null }
  } catch { return { text: '', by: null, at: null } }
}

// GET /api/admin/desk/mine — Inbox conversations assigned to me that still
// need us (only with the Inbox area), the help chats I'm in, my requests
// waiting for the owner's OK, whether I'm away, and the handover note.
router.get('/mine', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const { permissions } = await adminAccess(me)
    const inbox = permissions.includes('inbox')
      ? (await query(
        `SELECT first.thread_id, first.name, first.subject, latest.created_at, ${EFFECTIVE_STATUS_SQL} AS state
           FROM contact_thread_state st
           JOIN LATERAL (SELECT thread_id, name, subject FROM contact_messages WHERE thread_id = st.thread_id ORDER BY created_at ASC LIMIT 1) first ON true
           JOIN LATERAL (SELECT direction, created_at FROM contact_messages WHERE thread_id = st.thread_id ORDER BY created_at DESC LIMIT 1) latest ON true
          WHERE st.assigned_to = $1
          ORDER BY latest.created_at DESC LIMIT 50`,
        [me],
      )).rows.filter((r) => r.state !== 'done')
      : []
    const { rows: chats } = await query(
      `SELECT id, name, updated_at FROM help_chats WHERE claimed_by = $1 AND status = 'open' ORDER BY updated_at DESC LIMIT 20`,
      [me],
    )
    const { rows: approvals } = await query(
      `SELECT id, description, created_at FROM admin_approvals WHERE requested_by = $1 AND status = 'pending' AND expires_at > now() ORDER BY created_at DESC LIMIT 20`,
      [me],
    )
    const { rows: [u] } = await query('SELECT admin_away_at, admin_away_note FROM users WHERE id = $1', [me])
    return res.json({
      inbox: inbox.map((r) => ({ threadId: r.thread_id, name: r.name, subject: r.subject, at: r.created_at, state: r.state })),
      helpChats: chats.map((c) => ({ id: c.id, name: c.name, at: c.updated_at })),
      approvals: approvals.map((a) => ({ id: a.id, description: a.description, at: a.created_at })),
      away: u?.admin_away_at ? { since: u.admin_away_at, note: u.admin_away_note || '' } : null,
      note: await readNote(),
    })
  } catch (error) {
    console.error('admin desk mine failed:', error.message)
    return res.status(500).json({ error: 'Could not load your work.' })
  }
})

// PUT /api/admin/desk/away { away, note? } — going away hands my open Inbox
// conversations back to nobody and switches me off the help desk; nobody
// else can assign me new work until I'm back. Chats I'm in stay mine, so I
// can end or transfer them.
router.put('/away', ...admin, async (req, res) => {
  const away = req.body?.away === true
  const note = String(req.body?.note || '').replace(/\s+/g, ' ').trim().slice(0, MAX_AWAY_NOTE)
  const me = req.auth.sub
  try {
    if (!away) {
      await query('UPDATE users SET admin_away_at = NULL, admin_away_note = NULL WHERE id = $1', [me])
      return res.json({ away: null, handedBack: 0 })
    }
    const { rows: [u] } = await query(
      `UPDATE users SET admin_away_at = COALESCE(admin_away_at, now()), admin_away_note = $2, help_desk_on = false
        WHERE id = $1 RETURNING admin_away_at`,
      [me, note || null],
    )
    const { rowCount } = await query(
      `UPDATE contact_thread_state SET assigned_to = NULL, updated_by = $1, updated_at = now()
        WHERE assigned_to = $1 AND status <> 'done'`,
      [me],
    )
    return res.json({ away: { since: u.admin_away_at, note }, handedBack: rowCount })
  } catch (error) {
    console.error('admin away failed:', error.message)
    return res.status(500).json({ error: 'Could not update.' })
  }
})

// GET|PUT /api/admin/desk/note — the handover note at the top of the admin
// panel. Any admin edits it; `baseAt` (when they started editing) stops one
// admin from writing over another's change without seeing it.
router.get('/note', ...admin, async (_req, res) => {
  try { return res.json({ note: await readNote() }) } catch (error) {
    console.error('handover note read failed:', error.message)
    return res.status(500).json({ error: 'Could not load the note.' })
  }
})

router.put('/note', ...admin, async (req, res) => {
  const text = String(req.body?.text ?? '').replace(/\r\n/g, '\n').trim()
  if (text.length > MAX_NOTE) return res.status(400).json({ error: `Keep the note under ${MAX_NOTE} characters.` })
  try {
    const cur = await readNote()
    const baseAt = req.body?.baseAt || null
    if ((cur.at || null) !== baseAt) return res.status(409).json({ error: 'Someone changed the note while you were typing. Here’s theirs; add yours to it.', note: cur })
    const { rows: [u] } = await query('SELECT name FROM users WHERE id = $1', [req.auth.sub])
    const note = { text, by: u?.name || 'An admin', at: new Date().toISOString() }
    await query(
      `INSERT INTO site_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [NOTE_KEY, JSON.stringify(note)],
    )
    return res.json({ note })
  } catch (error) {
    console.error('handover note save failed:', error.message)
    return res.status(500).json({ error: 'Could not save the note.' })
  }
})

// Recently viewed (#1237): GET the list, POST one the admin opened from the
// search box, DELETE to clear it. People opened in Find a user are noted by
// the server itself (GET /api/admin/users/:id).
router.get('/recent', ...admin, async (req, res) => {
  try {
    const { permissions } = await adminAccess(req.auth.sub)
    return res.json({ recent: await recentFor(req.auth.sub, permissions) })
  } catch (error) {
    console.error('recent views read failed:', error.message)
    return res.status(500).json({ error: 'Could not load what you viewed.' })
  }
})

router.post('/recent', ...admin, async (req, res) => {
  await noteRecent(req.auth.sub, req.body)
  return res.status(204).end()
})

router.delete('/recent', ...admin, async (req, res) => {
  try {
    await query('DELETE FROM admin_recent_views WHERE admin_id = $1', [req.auth.sub])
    return res.json({ ok: true })
  } catch (error) {
    console.error('recent views clear failed:', error.message)
    return res.status(500).json({ error: 'Could not clear the list.' })
  }
})

export default router
